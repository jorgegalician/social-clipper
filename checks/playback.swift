import Cocoa
import CoreAudio
import WebKit
import ScreenCaptureKit

func defaultOutputLatencyMs() -> Int {
    var devID = AudioDeviceID(0)
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyDefaultOutputDevice,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &devID) == noErr,
          devID != kAudioObjectUnknown else { return 0 }
    var rate: Double = 0
    size = UInt32(MemoryLayout<Double>.size)
    addr = AudioObjectPropertyAddress(
        mSelector: kAudioDevicePropertyNominalSampleRate,
        mScope: kAudioObjectPropertyScopeOutput,
        mElement: kAudioObjectPropertyElementMain
    )
    guard AudioObjectGetPropertyData(devID, &addr, 0, nil, &size, &rate) == noErr, rate > 0 else { return 0 }
    func u32(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope) -> UInt32 {
        var value: UInt32 = 0
        var s = UInt32(MemoryLayout<UInt32>.size)
        var a = AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
        return AudioObjectGetPropertyData(obj, &a, 0, nil, &s, &value) == noErr ? value : 0
    }
    let devLat = u32(devID, kAudioDevicePropertyLatency, kAudioObjectPropertyScopeOutput)
    let safety = u32(devID, kAudioDevicePropertySafetyOffset, kAudioObjectPropertyScopeOutput)
    let buffer = u32(devID, kAudioDevicePropertyBufferFrameSize, kAudioObjectPropertyScopeOutput)
    var streamsSize: UInt32 = 0
    var streamsAddr = AudioObjectPropertyAddress(
        mSelector: kAudioDevicePropertyStreams,
        mScope: kAudioObjectPropertyScopeOutput,
        mElement: kAudioObjectPropertyElementMain
    )
    var streamLat: UInt32 = 0
    if AudioObjectGetPropertyDataSize(devID, &streamsAddr, 0, nil, &streamsSize) == noErr, streamsSize > 0 {
        var streams = [AudioStreamID](repeating: 0, count: Int(streamsSize) / MemoryLayout<AudioStreamID>.size)
        if AudioObjectGetPropertyData(devID, &streamsAddr, 0, nil, &streamsSize, &streams) == noErr {
            streamLat = streams.map { u32($0, kAudioStreamPropertyLatency, kAudioObjectPropertyScopeGlobal) }.max() ?? 0
        }
    }
    return Int((Double(devLat + streamLat + safety + buffer) / rate * 1000).rounded())
}

func fail(_ reason: String) -> Never {
    fputs("FAIL playback: \(reason)\n", stderr)
    exit(1)
}

// Count 10 ms blocks containing each fixture tone. Never store captured sound.
final class Probe: NSObject, SCStreamOutput, SCStreamDelegate, WKScriptMessageHandlerWithReply {
    let studio = Studio()
    var activity: NSObjectProtocol?
    var capture: SCStream!
    var window: NSWindow!
    var audioReady = false
    var audioReadyWaiter: CheckedContinuation<Void, Never>?
    var low = 0, high = 0, clicks = 0, dropouts = 0, distorted = 0
    var seenTone = false, inGap = false, toneBlocks = 0
    var prevSample: Float = 0
    var hasPrev = false
    var samples = [Float]()

    func stream(_ stream: SCStream, didStopWithError error: Error) { fail(error.localizedDescription) }

    func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard let data = buffer.dataBuffer, let format = buffer.formatDescription?.audioStreamBasicDescription,
              format.mSampleRate == 48000, format.mChannelsPerFrame == 1,
              format.mFormatFlags & kAudioFormatFlagIsFloat != 0 else { fail("unexpected capture format") }
        var block = [Float](repeating: 0, count: buffer.numSamples)
        let size = block.count * 4
        guard CMBlockBufferCopyDataBytes(data, atOffset: 0, dataLength: size, destination: &block) == 0
            else { fail("audio read failed") }
        if !audioReady {
            audioReady = true
            let waiter = audioReadyWaiter
            audioReadyWaiter = nil
            waiter?.resume()
        }
        for sample in block {
            // A 0.035-peak 1000 Hz sine at 48 kHz has max step 0.0046; >0.015 catches pops/clicks.
            if hasPrev && abs(sample - prevSample) > 0.015 { clicks += 1 }
            prevSample = sample
            hasPrev = true
            samples.append(sample)
            if samples.count == 480 {
                // Require a dominant tone so unrelated system audio cannot easily count.
                let rms = sqrt(Double(samples.reduce(Float(0)) { $0 + $1*$1 }) / 480)
                let threshold = max(0.003, rms * 1.15)
                let amp500 = amplitude(500), amp1000 = amplitude(1000)
                let active = amp500 > threshold || amp1000 > threshold
                if amp500 > threshold { low += 1 }
                if amp1000 > threshold { high += 1 }
                if active {
                    if inGap { dropouts += 1; inGap = false }
                    seenTone = true
                    toneBlocks += 1
                    // Skip first 2 blocks (fade-in/settling), then reject harmonic/artifact distortion.
                    if toneBlocks > 2 && rms > 0.005 {
                        let toneRms = max(amp500, amp1000) / sqrt(2.0)
                        let residual = sqrt(max(0.0, rms*rms - toneRms*toneRms)) / rms
                        if residual > 0.25 { distorted += 1 }
                    }
                } else if seenTone && rms < 0.003 {
                    inGap = true
                }
                samples.removeAll(keepingCapacity: true)
            }
        }
    }

    // Goertzel magnitude at a single frequency, normalized to peak amplitude.
    func amplitude(_ hz: Double) -> Double {
        let c = 2 * cos(2 * Double.pi * hz / 48000)
        var a = 0.0, b = 0.0
        for x in samples { (a,b) = (Double(x) + c*a - b, a) }
        return sqrt(a*a + b*b - c*a*b) * 2 / Double(samples.count)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping (Any?, String?) -> Void) {
        let body = message.body as? [String:Any] ?? [:]
        switch body["action"] as? String {
        case "phase": reply(CommandLine.arguments[2],nil)
        case "latency": reply(defaultOutputLatencyMs(),nil)
        case "meter":
            guard capture != nil else { fail("audio meter requested without capture") }
            reply([low,high,clicks,dropouts,distorted],nil)
            low = 0; high = 0; clicks = 0; dropouts = 0; distorted = 0
            seenTone = false; inGap = false; toneBlocks = 0; hasPrev = false
            samples.removeAll(keepingCapacity: true)
        case "quit":
            print("PASS edit pending, quitting")
            app.terminate(nil)
        case "log": print(body["text"] ?? ""); reply(true,nil)
        case "fail", "pass":
            let passed = body["action"] as? String == "pass"
            let reason = body["text"] as? String ?? "unknown"
            Task { @MainActor in
                if let capture {
                    do { try await capture.stopCapture() }
                    catch { fail(error.localizedDescription) }
                }
                if !passed { fail(reason) }
                print("PASS playback")
                exit(0)
            }
        default: studio.userContentController(controller, didReceive: message, replyHandler: reply)
        }
    }

    @MainActor func start() async throws {
        guard CGPreflightScreenCaptureAccess() else {
            fail("macOS Screen & System Audio Recording permission required for the test runner")
        }
        // Keep timers and WKWebView rAF unthrottled under .accessory activation policy.
        activity = ProcessInfo.processInfo.beginActivity(
            options: [.userInitiated, .latencyCritical],
            reason: "Social Clipper playback verification"
        )
        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "studio")
        let script = try ["editor", "playback"].map {
            try String(contentsOfFile: "checks/\($0).js", encoding: .utf8)
        }.joined(separator: "\n")
        cfg.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: cfg)
        window = NSWindow(contentRect: NSRect(x:0,y:0,width:1080,height:760), styleMask:[.titled], backing:.buffered, defer:false)
        window.title = "Social Clipper · Playback check"
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.contentView = web
        studio.web = web
        app.delegate = studio
        reportProgress = { fraction in DispatchQueue.main.async { web.evaluateJavaScript("bridgeProgress(\(fraction))") } }
        window.orderFrontRegardless()
        // Only these phases read the audio meter. Avoid opening a stream
        // for each short-lived visual check while macOS tears down the last.
        if ["edit", "negative"].contains(CommandLine.arguments[2]) {
            try await startMeter()
        }
        web.loadFileURL(root.appendingPathComponent("studio.html"), allowingReadAccessTo: root)
    }

    @MainActor func startMeter() async throws {
        let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
        guard let display = content.displays.first else { fail("display unavailable") }
        // WebKit plays through a separate GPU process. Including just the host
        // drops its audio. Exclude unrelated apps so they cannot mask the tones.
        let others = content.applications.filter {
            $0.processID != getpid() && !$0.bundleIdentifier.hasPrefix("com.apple.WebKit.")
        }
        let filter = SCContentFilter(display: display, excludingApplications: others, exceptingWindows: [])
        let settings = SCStreamConfiguration()
        settings.capturesAudio = true
        settings.channelCount = 1
        settings.sampleRate = 48000
        capture = SCStream(filter: filter, configuration: settings, delegate: self)
        try capture.addStreamOutput(self, type: .audio, sampleHandlerQueue: .main)
        try await capture.startCapture()
        // Wait for ScreenCaptureKit to start delivering PCM buffers before playback begins.
        if !audioReady {
            await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
                audioReadyWaiter = cont
                DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(5)) { [weak self] in
                    guard let self, let waiter = self.audioReadyWaiter else { return }
                    self.audioReadyWaiter = nil
                    waiter.resume()
                }
            }
            if !audioReady { fail("audio capture produced no samples") }
        }
    }
}

// Production Swift handles configuration, drafts, PNG transport and ProRes encoding.
// Only the external Resolve process is replaced.
func fixtureBridge(_ action: String, _ args: Dict) throws -> Dict {
    switch action {
    case "list": return ["items":[],"active":"clip","project":"test"]
    case "load", "marks":
        let data = try Data(contentsOf: root.appendingPathComponent("clip.json"))
        guard let clip = try JSONSerialization.jsonObject(with: data) as? Dict else { fail("Invalid clip") }
        return clip
    case "apply":
        try json(args).write(to: root.appendingPathComponent("apply.json"), options: .atomic)
        return ["id":["test","reel"],"name":"Verified reel","marked":false,"record":0]
    case "transcribe": return try fixtureHelper(args)
    case "fileOnly":
        // Swift removes this overlay once the export returns.
        guard let movie = args["movie"] as? String else { fail("missing overlay") }
        try json(args).write(to: root.appendingPathComponent("file.json"), options: .atomic)
        try fm.copyItem(atPath: movie, toPath: root.appendingPathComponent("band.mov").path)
        return ["file":"/tmp/Verified.mp4","name":"Verified.mp4"]
    default: throw Failure("Unexpected bridge call: \(action)")
    }
}

/// A real child process, so Cancel and progress use the production path.
/// Helpers end by themselves in case a failed check exits first.
var transcriptions = 0
func fixtureHelper(_ args: Dict) throws -> Dict {
    transcriptions += 1
    let script = transcriptions == 1
        ? "trap 'echo \"{\\\"error\\\":\\\"Cancelled.\\\",\\\"cancelled\\\":true}\"; exit 0' TERM; cat >/dev/null; echo '{\"progress\":0.5}'; while [ $SECONDS -lt 10 ]; do sleep 0.1; done"
        : "cat >/dev/null; echo '{\"words\":[[0,1,\"Fresh\"],[1,2,\"words.\"]]}'"
    return try runHelper(URL(fileURLWithPath: "/bin/bash"), ["-c", script], payload: args, keepMovieOnSilence: false)
}

func verifyHost() throws {
    func check(_ ok: Bool, _ what: String) { if !ok { fail(what) } }
    func message(_ work: () throws -> Void) -> String? {
        do { try work(); return nil } catch { return error.localizedDescription }
    }
    // Space
    let light = spaceEstimate(frames: 300, fps: 30, w: 1080, h: 1920, captions: true, timeline: false, video: true, codec: "h264", rate: 8000)
    let heavy = spaceEstimate(frames: 300, fps: 30, w: 1080, h: 1920, captions: true, timeline: true, video: true, codec: "prores", rate: 0)
    check(light.0 == 21_000_000 && light.1 == 10_000_000 && heavy.0 == 360_000_000 && heavy.1 == 270_000_000, "space estimate \(light) \(heavy)")
    let disk = Volume(id: "a" as NSString, name: "Disk", free: 2_000_000_000)
    let same = Volume(id: "a" as NSString, name: "Disk", free: 2_000_000_000)
    let other = Volume(id: "b" as NSString, name: "Card", free: 600_000_000)
    check(message { try requireSpace([(disk, 1_000_000_000), (same, 100_000_000)]) } == nil, "enough space was refused")
    check(message { try requireSpace([(disk, 1_000_000_000), (same, 900_000_000)]) }?.contains("Disk") == true, "one volume must hold both files")
    check(message { try requireSpace([(disk, 1_000_000_000), (other, 200_000_000)]) }?.contains("Card") == true, "full export volume")
    check((volume(for: root.path + "/missing/folder")?.free ?? 0) > 0, "free space of a folder that does not exist yet")
    // Clearing previews
    let drafts = root.appendingPathComponent("Drafts")
    let keep = ["words.json", "edits.json", "clip.json"], drop = ["preview-v4.mp4", ".preview-v4.ab.mp4", "preview-v4-panels.json", "motion-v3.json"]
    for key in ["probe-old", "probe-open"] {
        let folder = drafts.appendingPathComponent(key)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        for name in keep + drop { try Data("x".utf8).write(to: folder.appendingPathComponent(name)) }
    }
    let listed = rebuildableFiles(excluding: "probe-open").filter { $0.path.contains("/probe-") }
    check(Set(listed.map(\.lastPathComponent)) == Set(drop) && listed.allSatisfy { $0.path.contains("/probe-old/") }, "rebuildable files \(listed)")
    for key in ["probe-old", "probe-open"] { try fm.removeItem(at: drafts.appendingPathComponent(key)) }
    // Cancelling before start, and a helper stuck in a call that ignores the request
    let bash = URL(fileURLWithPath: "/bin/bash")
    jobs.cancel(op: "early")
    check(message { _ = try runHelper(bash, ["-c", "echo '{}'"], payload: ["op": "early"], keepMovieOnSilence: false) } == cancelledReply, "cancel before start")
    jobs.grace = 0.3
    DispatchQueue.global().asyncAfter(deadline: .now() + 0.5) { jobs.cancel(op: "stuck") }
    let began = Date()
    check(message { _ = try runHelper(bash, ["-c", "trap '' TERM; exec 2>/dev/null; while [ $SECONDS -lt 8 ]; do :; done"], payload: ["op": "stuck"], keepMovieOnSilence: true) } == forcedCancelReply
          && Date().timeIntervalSince(began) < 5 && !jobs.running, "stuck helper")
    jobs.grace = 10
    print("PASS disk space, preview clearing and cancelled helpers")
}

func runProbe() {
    app.setActivationPolicy(.accessory)
    let probe = Probe()
    DispatchQueue.global().asyncAfter(deadline:.now()+90) { fail("90s timeout") }
    Task { @MainActor in
        do {
            if CommandLine.arguments[2] == "edit" { try verifyHost() }
            try await probe.start()
        } catch { fail(error.localizedDescription) }
    }
    app.run()
}
