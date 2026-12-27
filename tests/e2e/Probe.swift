import Cocoa
import CoreAudio
import WebKit
import ScreenCaptureKit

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
    var meterStart = CMClockGetTime(CMClockGetHostTimeClock()).seconds
    var firstToneMs = [-1, -1]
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
        let pts = CMSampleBufferGetPresentationTimeStamp(buffer).seconds
        for (offset, sample) in block.enumerated() {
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
                    let tone = amp500 > amp1000 ? 0 : 1
                    if firstToneMs[tone] < 0 {
                        // ScreenCaptureKit can deliver buffers tens of milliseconds late.
                        // Use the time of the last sample confirming the new tone.
                        let elapsed = pts + Double(offset)/format.mSampleRate - meterStart
                        if elapsed >= 0 { firstToneMs[tone] = Int((elapsed*1000).rounded()) }
                    }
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
        case "onsets": reply(firstToneMs,nil)
        case "meter":
            guard capture != nil else { fail("audio meter requested without capture") }
            reply([low,high,clicks,dropouts,distorted],nil)
            meterStart = CMClockGetTime(CMClockGetHostTimeClock()).seconds
            firstToneMs = [-1, -1]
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
        cfg.setURLSchemeHandler(PreviewSound(), forURLScheme: PreviewSound.scheme)
        cfg.setURLSchemeHandler(CaptionFrames(studio), forURLScheme: CaptionFrames.scheme)
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "studio")
        let script = try ["editor", "playback"].map {
            try String(contentsOfFile: "tests/e2e/\($0).js", encoding: .utf8)
        }.joined(separator: "\n")
        cfg.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: cfg)
        // Switching Spaces hides the window for about a second, and WebKit slows hidden pages.
        // WebKit's own test switch stops that, so using the Mac does not fail the check.
        let occlusion = Selector(("_setWindowOcclusionDetectionEnabled:"))
        guard web.responds(to: occlusion) else { fail("WebKit no longer offers the occlusion switch") }
        typealias SetFlag = @convention(c) (AnyObject, Selector, Bool) -> Void
        unsafeBitCast(web.method(for: occlusion), to: SetFlag.self)(web, occlusion, false)
        window = NSWindow(contentRect: NSRect(x:0,y:0,width:1080,height:760), styleMask:[.titled], backing:.buffered, defer:false)
        window.title = "Social Clipper · Playback check"
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary] // Stay visible in Mission Control.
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
    case "media":
        return ["project": mediaProject as Any? ?? NSNull(), "files": mediaFiles.map { name, state in
            ["name": name, "size": 1_500_000_000, "state": state,
             "uses": state == "unknown" ? [] : [["project": "Episode", "timelines": state == "used" ? ["Reel 1"] : [], "checked": "2026-12-22"]]]
        }]
    case "fileOnly":
        // Swift removes this overlay once the export returns.
        guard let movie = args["movie"] as? String else { fail("missing overlay") }
        let band = args["captionBand"] as? Bool == true
        try json(args).write(to: root.appendingPathComponent(band ? "file.json" : "custom.json"), options: .atomic)
        try fm.copyItem(atPath: movie, toPath: root.appendingPathComponent(band ? "band.mov" : "custom.mov").path)
        return ["file":"/tmp/Verified.mp4","name":"Verified.mp4"]
    default: throw Failure("Unexpected bridge call: \(action)")
    }
}

/// Files that the fake project check reports. Nothing here reaches the real Trash.
var mediaProject: String? = "Episode"
var mediaFiles = [("Captions-0000000A.mov", "used"), ("Captions-0000000B.mov", "unused"), ("Captions-0000000C.mov", "unknown")]
var trashed: [String] = []
func catchTrash() {
    moveToTrash = { url in
        trashed.append(url.path)
        mediaFiles.removeAll { $0.0 == url.lastPathComponent }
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
    let drafts = root.appendingPathComponent("Drafts")
    let keep = ["words.json", "edits.json", "clip.json"], drop = ["preview-v2.wav", "preview-v4.mp4", ".preview-v4.ab.mp4", "preview-v4-panels.json", "motion-v3.json"]
    for key in ["probe-old", "probe-open"] {
        let folder = drafts.appendingPathComponent(key)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        for name in keep + drop { try Data("x".utf8).write(to: folder.appendingPathComponent(name)) }
    }
    let listed = rebuildableFiles(excluding: "probe-open").filter { $0.path.contains("/probe-") }
    check(Set(listed.map(\.lastPathComponent)) == Set(drop) && listed.allSatisfy { $0.path.contains("/probe-old/") }, "rebuildable files \(listed)")
    for key in ["probe-old", "probe-open"] { try fm.removeItem(at: drafts.appendingPathComponent(key)) }
    let store = root.appendingPathComponent("Ranges")
    try fm.createDirectory(at: store, withIntermediateDirectories: true)
    for name in ["Range-old.mov", "Range-open.mov", "Range-old.mov.json"] { try Data("x".utf8).write(to: store.appendingPathComponent(name)) }
    let ranges = rebuildableFiles(excluding: nil, range: "Range-open.mov").filter { $0.path.contains("/Ranges/") }
    check(ranges.map(\.lastPathComponent) == ["Range-old.mov"], "unused range renders \(ranges)")
    try fm.removeItem(at: store)
    // Reel media. Only files that the new check still calls unused may be moved.
    let files = mediaFiles, all = files.map(\.0)
    let names = { (d: Dict) in (d["files"] as? [Dict] ?? []).compactMap { $0["name"] as? String } }
    try check(names(reelMedia(open: nil)) == all && trashed.isEmpty, "listing Reel media moved a file")
    try check(names(reelMedia(open: all[1], trashing: [all[1]])) == all && trashed.isEmpty, "render of the open clip")
    mediaProject = nil
    check(message { _ = try reelMedia(open: nil, trashing: all) } != nil && trashed.isEmpty, "Trash without a project check")
    mediaProject = "Episode"
    try check(names(reelMedia(open: nil, trashing: all)) == [all[0], all[2]]
          && trashed == [root.appendingPathComponent(all[1]).path], "only unused Reel media goes to the Trash \(trashed)")
    mediaFiles = files
    trashed = []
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
    // The encoder starts on one thread of the queue and is waited for on another.
    let block = Data(count: 200_000)
    func finishes(_ work: @escaping () -> Void) -> Bool {
        let done = DispatchSemaphore(value: 0)
        queue.async { work(); done.signal() }
        return done.wait(timeout: .now() + 3) == .success
    }
    for i in 0..<400 {
        let job = Process(), input = Pipe(), exit = Exit(of: job)
        job.executableURL = URL(fileURLWithPath: "/bin/cat")
        job.standardInput = input
        job.standardOutput = FileHandle.nullDevice
        check(finishes { try! job.run() }, "encoder start")
        for n in 0..<(i % 20) {
            check(finishes { try! input.fileHandleForWriting.write(contentsOf: block) }, "encoder input")
            if n % 5 == 0 { DispatchQueue.global().async { usleep(300) } }
            usleep(20)
        }
        check(finishes { input.fileHandleForWriting.closeFile(); exit.wait() }, "missed the end of an encoder")
    }
    check([23.976, 23.98, 29.97, 47.952, 59.94, 119.88, 25, 30].map(exactRate)
          == ["24000/1001", "24000/1001", "30000/1001", "48000/1001", "60000/1001", "120000/1001", "25.0", "30.0"], "caption rates")
    print("PASS disk space, preview clearing, Reel media, cancelled helpers, encoder exits and caption rates")
}

func runProbe() {
    app.setActivationPolicy(.accessory)
    catchTrash()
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
