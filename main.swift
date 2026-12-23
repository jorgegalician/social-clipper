import AppKit
import AVFoundation
import CoreAudio
import WebKit
#if !VERIFICATION
import Sparkle
let updates = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: nil, userDriverDelegate: nil)
#endif
typealias Dict = [String:Any]
let fm = FileManager.default
#if VERIFICATION
let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
#else
let root = fm.homeDirectoryForCurrentUser.appendingPathComponent("Movies/Social Clipper")
#endif
let captionStyleCount = 32
let configURL = root.appendingPathComponent("config.json")
let defaultExportDir = fm.homeDirectoryForCurrentUser.appendingPathComponent("Desktop").path
let resources = Bundle.main.resourceURL!
let queue = DispatchQueue(label:"studio.render")
let app = NSApplication.shared
signal(SIGPIPE, SIG_IGN)

func systemLang() -> String {
    (Locale.preferredLanguages.first?.lowercased().hasPrefix("es") == true) ? "es" : "en"
}

func isValidHexColor(_ s: String) -> Bool {
    if s.isEmpty { return true }
    guard s.count == 7, s.first == "#" else { return false }
    let hex = CharacterSet(charactersIn: "0123456789abcdefABCDEF")
    return s.dropFirst().unicodeScalars.allSatisfy { hex.contains($0) }
}

func readStoredConfig() -> (language: String, exportDir: String, allowSplit: Bool, saveTimeline: Bool, exportVideo: Bool, styleIndex: Int, styleSize: String, stylePos: String, styleColor: String, styleDefaults: [String:[String:String]], previewPct: Double, dockHeight: Double) {
    var language = "auto"
    var exportDir = defaultExportDir
    var allowSplit = true
    var saveTimeline = true
    var exportVideo = true
    var styleIndex = 0
    var styleSize = ".081"
    var stylePos = ".65"
    var styleColor = ""
    var styleDefaults = [String:[String:String]]()
    var previewPct = 35.0
    var dockHeight = 156.0
    if let data = try? Data(contentsOf: configURL),
       let obj = try? JSONSerialization.jsonObject(with: data) as? Dict {
        if let l = obj["language"] as? String, ["auto", "en", "es"].contains(l) { language = l }
        if let sp = obj["allowSplit"] as? Bool { allowSplit = sp }
        if let st = obj["saveTimeline"] as? Bool { saveTimeline = st }
        if let ev = obj["exportVideo"] as? Bool { exportVideo = ev }
        if let si = obj["styleIndex"] as? Int, si >= 0, si < captionStyleCount { styleIndex = si }
        if let ss = obj["styleSize"] as? String, [".066", ".081", ".1", ".13"].contains(ss) { styleSize = ss }
        if let spos = obj["stylePos"] as? String, [".42", ".54", ".65"].contains(spos) { stylePos = spos }
        if let sc = obj["styleColor"] as? String, isValidHexColor(sc) { styleColor = sc }
        styleDefaults = obj["styleDefaults"] as? [String:[String:String]] ?? [:]
        if let pp = obj["previewPct"] as? Double { previewPct = max(20.0, min(65.0, pp)) }
        if let dh = obj["dockHeight"] as? Double { dockHeight = max(135.0, min(420.0, dh)) }
        if let dir = obj["exportDir"] as? String {
            let trimmed = dir.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { exportDir = (trimmed as NSString).expandingTildeInPath }
        }
    }
    return (language, exportDir, allowSplit, saveTimeline, exportVideo, styleIndex, styleSize, stylePos, styleColor, styleDefaults, previewPct, dockHeight)
}

func effectiveLang(_ language: String? = nil) -> String {
    let pref = language ?? readStoredConfig().language
    if pref == "es" || pref == "en" { return pref }
    return systemLang()
}

func localized(_ en: String, _ es: String) -> String {
    effectiveLang() == "es" ? es : en
}

func buildMenu(lang: String) {
    let isEs = lang == "es"
    let menu = NSMenu()
    let items: [(String, [(String, String, String)])] = [
        ("Social Clipper", [(isEs ? "Salir de Social Clipper" : "Quit Social Clipper", "q", "terminate:")]),
        (isEs ? "Edición" : "Edit", [
            (isEs ? "Deshacer" : "Undo", "z", "undoClip:"),
            (isEs ? "Rehacer" : "Redo", "z", "redoClip:"),
            (isEs ? "Cortar" : "Cut", "x", "cut:"),
            (isEs ? "Copiar" : "Copy", "c", "copy:"),
            (isEs ? "Pegar" : "Paste", "v", "paste:"),
            (isEs ? "Seleccionar todo" : "Select All", "a", "selectAll:")
        ])
    ]
    for (label, commands) in items {
        let sub = NSMenu(title: label)
        #if !VERIFICATION
        if label == "Social Clipper" {
            sub.addItem(withTitle: isEs ? "Acerca de Social Clipper" : "About Social Clipper",
                        action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
            let check = sub.addItem(withTitle: isEs ? "Buscar actualizaciones…" : "Check for Updates…",
                                    action: #selector(SPUStandardUpdaterController.checkForUpdates(_:)), keyEquivalent: "")
            check.target = updates
            sub.addItem(.separator())
        }
        #endif
        for (name, key, sel) in commands {
            let item = sub.addItem(withTitle: name, action: Selector(sel), keyEquivalent: key)
            if sel == "redoClip:" { item.keyEquivalentModifierMask = [.command, .shift] }
            if key == "z" { item.target = app.delegate }
        }
        menu.addItem(withTitle: label, action: nil, keyEquivalent: "").submenu = sub
    }
    app.mainMenu = menu
}

struct Failure: LocalizedError {
    let errorDescription: String?
    let keepMovie: Bool
    init(_ text:String, keepMovie: Bool = false){errorDescription=text; self.keepMovie=keepMovie}
}
// The page recognizes these instead of showing them as errors.
let cancelledReply = "SC_CANCELLED"
let forcedCancelReply = "SC_CANCELLED_FORCED"

/// FFmpeg's name for a Resolve rate, which rounds NTSC rates. Same rule as exact_rate in render.py.
func exactRate(_ fps: Double) -> String {
    let nominal = (fps * 1.001).rounded()
    let ntsc = abs(fps - fps.rounded()) > 0.01 && abs(fps - nominal / 1.001) < 0.005
    return ntsc ? "\(Int(nominal) * 1000)/1001" : String(fps)
}

/// Waits for a process that another thread started. Process.waitUntilExit() can then miss
/// the exit and never return. Create this before running the process.
final class Exit {
    private let done = DispatchSemaphore(value: 0)
    init(of job: Process) { job.terminationHandler = { [done] _ in done.signal() } }
    func wait() { done.wait(); done.signal() }
}

/// Tracks the one running helper so Cancel works while the serial queue waits on it.
final class Jobs {
    private let lock = NSLock()
    private var process: Process?
    private var cancelledOp: String?
    private var closed = false
    var grace = 10.0
    var running: Bool { lock.lock(); defer { lock.unlock() }; return process != nil }

    func start(_ job: Process, op: String?) throws {
        lock.lock(); defer { lock.unlock() }
        if closed || (op != nil && op == cancelledOp) { throw Failure(cancelledReply) }
        try job.run()
        process = job
    }
    func finish() { lock.lock(); process = nil; lock.unlock() }
    func wasCancelled(_ op: String?) -> Bool {
        lock.lock(); defer { lock.unlock() }
        return closed || (op != nil && op == cancelledOp)
    }
    func cancel(op: String) { lock.lock(); cancelledOp = op; let job = process; lock.unlock(); stop(job) }
    func close() { lock.lock(); closed = true; let job = process; lock.unlock(); stop(job) }

    private func stop(_ job: Process?) {
        guard let job, job.isRunning else { return }
        job.terminate()
        // Python cannot react while a call into Resolve is stuck.
        DispatchQueue.global().asyncAfter(deadline: .now() + grace) {
            if job.isRunning { kill(job.processIdentifier, SIGKILL) }
        }
    }
}
let jobs = Jobs()
var reportProgress: (Double) -> Void = { _ in }

/// Runs a helper that prints JSON lines: any number of progress values, then one result.
func runHelper(_ executable: URL, _ arguments: [String], payload: Dict, keepMovieOnSilence: Bool) throws -> Dict {
    let op = payload["op"] as? String
    let job = Process(), input = Pipe(), output = Pipe()
    job.executableURL = executable
    job.arguments = arguments
    job.standardInput = input
    job.standardOutput = output
    try jobs.start(job, op: op)
    defer {
        if job.isRunning { job.terminate() }
        job.waitUntilExit()
        jobs.finish()
    }
    do {
        defer { input.fileHandleForWriting.closeFile() }
        try input.fileHandleForWriting.write(contentsOf: json(payload))
    } catch where jobs.wasCancelled(op) {
        throw Failure(cancelledReply, keepMovie: keepMovieOnSilence)
    }
    var buffer = Data(), result: Dict?
    func consume(_ line: Data) {
        guard let d = (try? JSONSerialization.jsonObject(with: line)) as? Dict else { return }
        if d.count == 1, let fraction = d["progress"] as? Double { reportProgress(fraction) } else { result = d }
    }
    while true {
        let chunk = output.fileHandleForReading.availableData
        if chunk.isEmpty { break }
        buffer.append(chunk)
        while let end = buffer.firstIndex(of: 10) {
            consume(Data(buffer[buffer.startIndex..<end]))
            buffer = Data(buffer[(end + 1)...])
        }
    }
    consume(buffer)
    job.waitUntilExit()
    guard let d = result else {
        if jobs.wasCancelled(op) {
            let forced = job.terminationReason == .uncaughtSignal && job.terminationStatus == SIGKILL
            throw Failure(forced ? forcedCancelReply : cancelledReply, keepMovie: keepMovieOnSilence)
        }
        throw Failure(localized("Resolve did not respond.", "Resolve no respondió."), keepMovie: keepMovieOnSilence)
    }
    if let e = d["error"] as? String {
        throw Failure(d["cancelled"] as? Bool == true ? cancelledReply : e, keepMovie: d["keepMovie"] as? Bool == true)
    }
    return d
}

struct Volume { let id: NSObject; let name: String; let free: Int64 }
func volume(for path: String) -> Volume? {
    var url = URL(fileURLWithPath: path)
    while !fm.fileExists(atPath: url.path), url.path != "/" { url.deleteLastPathComponent() }
    guard let v = try? url.resourceValues(forKeys: [.volumeIdentifierKey, .volumeNameKey,
              .volumeAvailableCapacityForImportantUsageKey, .volumeAvailableCapacityKey]),
          let id = v.volumeIdentifier as? NSObject else { return nil }
    // Purgeable space is only reported for APFS. Other volumes return zero.
    let free = max(v.volumeAvailableCapacityForImportantUsage ?? 0, Int64(v.volumeAvailableCapacity ?? 0))
    return Volume(id: id, name: v.volumeName ?? url.path, free: free)
}

/// Typical sizes measured at 1080x1920. Returns bytes for (working folder, export folder).
func spaceEstimate(frames: Int, fps: Double, w: Int, h: Int, captions: Bool, timeline: Bool,
                   video: Bool, codec: String, rate: Int) -> (Int64, Int64) {
    let scale = Double(w * h) / (1080 * 1920), n = Double(frames)
    // ProRes 4444 for Resolve, a lossless strip for local composites.
    let overlay = captions ? n * scale * (timeline ? 300_000 : 70_000) : 0
    var file = 0.0
    if video {
        file = codec == "prores" ? n * scale * 900_000 : n / fps * (rate > 0 ? Double(rate) * 125 : 1_500_000 * scale)
    }
    // Resolve renders into the working folder before the file is moved.
    return (Int64(overlay + (timeline ? file : 0)), Int64(file))
}

func requireSpace(_ needs: [(Volume?, Int64)]) throws {
    let margin: Int64 = 500_000_000
    for (item, _) in needs {
        guard let item else { continue }
        let total = needs.reduce(Int64(0)) { $0 + ($1.0?.id.isEqual(item.id) == true ? $1.1 : 0) }
        if total > 0, total + margin > item.free {
            let gb = { (x: Int64) in String(format: "%.1f GB", Double(x) / 1e9) }
            throw Failure(localized(
                "Not enough space on \(item.name). This export needs about \(gb(total + margin)) and \(gb(item.free)) is free.",
                "No hay espacio suficiente en \(item.name). Esta exportación necesita unos \(gb(total + margin)) y quedan \(gb(item.free))."))
        }
    }
}

/// Tests replace this, so they never fill the real Trash.
var moveToTrash: (URL) throws -> Void = { try fm.trashItem(at: $0, resultingItemURL: nil) }

/// Movies that saved Reels link to, grouped by whether a Resolve project still uses them.
/// Checks the open project first, and moves only files that are still unused to the Trash.
func reelMedia(open: String?, trashing names: [String] = []) throws -> Dict {
    var args: Dict = [:]
    args["open"] = open
    var report = try bridge("media", args)
    guard !names.isEmpty else { return report }
    guard report["project"] is String else {
        throw Failure(localized("Open a project in Resolve so these files can be checked again first.",
                                "Abre un proyecto en Resolve para volver a comprobar estos archivos antes."))
    }
    report["files"] = try (report["files"] as? [Dict] ?? []).filter { file in
        guard let name = file["name"] as? String, names.contains(name), name != open,
              file["state"] as? String == "unused" else { return true }
        try moveToTrash(root.appendingPathComponent(name))
        return false
    }
    return report
}

/// Previews and analysis can be rebuilt. Transcripts, edits and caption movies are never listed.
func rebuildableFiles(excluding key: String?, range: String? = nil) -> [URL] {
    // Rendered ranges move out of this folder when a Reel starts using them.
    let ranges = ((try? fm.contentsOfDirectory(at: root.appendingPathComponent("Ranges"), includingPropertiesForKeys: [.fileSizeKey])) ?? [])
        .filter { $0.pathExtension == "mov" && $0.lastPathComponent != range }
    let drafts = root.appendingPathComponent("Drafts")
    let folders = (try? fm.contentsOfDirectory(at: drafts, includingPropertiesForKeys: nil)) ?? []
    return ranges + folders.filter { $0.lastPathComponent != key }.flatMap { folder in
        ((try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.fileSizeKey])) ?? []).filter {
            let name = $0.lastPathComponent
            return name.hasPrefix(".preview")
                || name.hasPrefix("preview") && [".mp4", ".wav", "-panels.json"].contains(where: name.hasSuffix)
                || name.hasPrefix("motion") && name.hasSuffix(".json")
        }
    }
}

func json(_ obj:Any) throws -> Data {try JSONSerialization.data(withJSONObject:obj)}
func bridge(_ action:String, _ args:Dict = [:]) throws -> Dict {
    #if VERIFICATION
    return try fixtureBridge(action, args)
    #else
    var payload = args
    if payload["lang"] == nil { payload["lang"] = effectiveLang() }
    return try runHelper(resources.appendingPathComponent("runtime/bin/python3"),
                         ["-E","-s","-S","-B",resources.appendingPathComponent("bridge.py").path,action],
                         payload: payload, keepMovieOnSilence: action == "apply")
    #endif
}

/// How long sound takes to reach the current output, including virtual devices.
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

/// Serves a draft preview's sound as interleaved 16-bit PCM. The page plays it from
/// memory because WebKit's video element needs about 300 ms to restart sound after a seek.
final class PreviewSound: NSObject, WKURLSchemeHandler {
    static let scheme = "previewsound"
    static let rate = 48000, channels = 2
    private var active = Set<ObjectIdentifier>()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        active.insert(id)
        let url = task.request.url!
        let file = URL(fileURLWithPath: url.path).resolvingSymlinksInPath()
        Task.detached(priority: .userInitiated) {
            let result: Result<Data, Error>
            do { result = .success(try await PreviewSound.decode(file)) } catch { result = .failure(error) }
            await MainActor.run {
                // WebKit raises an exception if a stopped task gets a reply.
                guard self.active.remove(id) != nil else { return }
                switch result {
                case .success(let pcm):
                    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
                        "Content-Type": "application/octet-stream", "Content-Length": "\(pcm.count)",
                        "Access-Control-Allow-Origin": "*"])!)
                    task.didReceive(pcm)
                    task.didFinish()
                case .failure(let error): task.didFailWithError(error)
                }
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { active.remove(ObjectIdentifier(task)) }

    static func decode(_ file: URL) async throws -> Data {
        guard file.path.hasPrefix(root.resolvingSymlinksInPath().path + "/") else { throw Failure("Not a preview") }
        let asset = AVURLAsset(url: file)
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw Failure("No sound") }
        let reader = try AVAssetReader(asset: asset)
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: channels,
            AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
        output.alwaysCopiesSampleData = false
        reader.add(output)
        guard reader.startReading() else { throw reader.error ?? Failure("Unreadable sound") }
        var pcm = Data()
        while let buffer = output.copyNextSampleBuffer() {
            guard let block = buffer.dataBuffer else { continue }
            pcm.append(try block.dataBytes())
        }
        guard reader.status == .completed else { throw reader.error ?? Failure("Unreadable sound") }
        return pcm
    }
}

/// Receives caption pictures as raw RGBA rows. Script messages cannot carry binary data,
/// and compressing each picture to PNG took most of an export.
final class CaptionFrames: NSObject, WKURLSchemeHandler {
    static let scheme = "captionframes"
    private weak var studio: Studio?
    private var active = Set<ObjectIdentifier>()
    init(_ studio: Studio) { self.studio = studio }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task), url = task.request.url!, body = task.request.httpBody
        let count = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "count" }?.value.flatMap(Int.init)
        active.insert(id)
        queue.async {
            var problem = ""
            do { try self.studio?.addFrames(body, count: count ?? 1) } catch { problem = error.localizedDescription }
            DispatchQueue.main.async {
                // WebKit raises an exception if a stopped task gets a reply.
                guard self.active.remove(id) != nil else { return }
                task.didReceive(HTTPURLResponse(url: url, statusCode: problem.isEmpty ? 200 : 500, httpVersion: nil, headerFields: [
                    "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*"])!)
                task.didReceive(Data(problem.utf8))
                task.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { active.remove(ObjectIdentifier(task)) }
}

class Studio:NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var win:NSWindow!
    var web:WKWebView!
    let encoderLock = NSLock()
    var meta=Dict(), encoder:Process?, encoderExit:Exit?, pipe:Pipe?, count=0, frameBytes=0
    var movie=root
    var latest:URL?

    @objc func undoClip(_ sender: Any) { web?.evaluateJavaScript("historyCommand(false)") }
    @objc func redoClip(_ sender: Any) { web?.evaluateJavaScript("historyCommand(true)") }

    func configPayload() -> Dict {
        let cfg = readStoredConfig()
        let sys = systemLang()
        return [
            "language": cfg.language,
            "systemLang": sys,
            "effectiveLang": effectiveLang(cfg.language),
            "allowSplit": cfg.allowSplit,
            "saveTimeline": cfg.saveTimeline,
            "exportVideo": cfg.exportVideo,
            "styleIndex": cfg.styleIndex,
            "styleSize": cfg.styleSize,
            "stylePos": cfg.stylePos,
            "styleColor": cfg.styleColor,
            "styleDefaults": cfg.styleDefaults,
            "previewPct": cfg.previewPct,
            "dockHeight": cfg.dockHeight,
            "exportDir": cfg.exportDir,
            "defaultExportDir": defaultExportDir
        ]
    }

    func updateConfig(_ patch: Dict) throws -> Dict {
        var cfg = readStoredConfig()
        if let l = patch["language"] as? String, ["auto", "en", "es"].contains(l) { cfg.language = l }
        if let sp = patch["allowSplit"] as? Bool { cfg.allowSplit = sp }
        if let st = patch["saveTimeline"] as? Bool { cfg.saveTimeline = st }
        if let ev = patch["exportVideo"] as? Bool { cfg.exportVideo = ev }
        if let si = patch["styleIndex"] as? Int, si >= 0, si < captionStyleCount { cfg.styleIndex = si }
        if let ss = patch["styleSize"] as? String, [".066", ".081", ".1", ".13"].contains(ss) { cfg.styleSize = ss }
        if let spos = patch["stylePos"] as? String, [".42", ".54", ".65"].contains(spos) { cfg.stylePos = spos }
        if let sc = patch["styleColor"] as? String, isValidHexColor(sc) { cfg.styleColor = sc }
        if let id = patch["defaultIndex"] as? Int, (0..<captionStyleCount).contains(id) {
            if let look = patch["defaultLook"] as? [String:String], let color = look["color"], isValidHexColor(color) {
                cfg.styleDefaults[String(id)] = look
            } else if patch["defaultLook"] is NSNull {
                cfg.styleDefaults.removeValue(forKey: String(id))
            }
            if id == cfg.styleIndex { cfg.styleColor = "" }
        }
        if let pp = patch["previewPct"] as? Double { cfg.previewPct = max(20.0, min(65.0, pp)) }
        else if let ppi = patch["previewPct"] as? Int { cfg.previewPct = max(20.0, min(65.0, Double(ppi))) }
        if let dh = patch["dockHeight"] as? Double { cfg.dockHeight = max(135.0, min(420.0, dh)) }
        else if let dhi = patch["dockHeight"] as? Int { cfg.dockHeight = max(135.0, min(420.0, Double(dhi))) }
        if let dir = patch["exportDir"] as? String {
            let trimmed = dir.trimmingCharacters(in: .whitespacesAndNewlines)
            cfg.exportDir = trimmed.isEmpty ? defaultExportDir : (trimmed as NSString).expandingTildeInPath
        }
        let stored: Dict = [
            "language": cfg.language, "allowSplit": cfg.allowSplit,
            "saveTimeline": cfg.saveTimeline, "exportVideo": cfg.exportVideo,
            "styleIndex": cfg.styleIndex, "styleSize": cfg.styleSize, "stylePos": cfg.stylePos, "styleColor": cfg.styleColor,
            "styleDefaults": cfg.styleDefaults,
            "previewPct": cfg.previewPct, "dockHeight": cfg.dockHeight,
            "exportDir": cfg.exportDir
        ]
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        try json(stored).write(to: configURL, options: .atomic)
        let lang = effectiveLang(cfg.language)
        DispatchQueue.main.async { buildMenu(lang: lang) }
        return configPayload()
    }

    func applicationDidFinishLaunching(_ note:Notification){
        do {
            try fm.createDirectory(at:root,withIntermediateDirectories:true)
            #if !VERIFICATION
            updates.startUpdater()
            // A Finder drag into Applications should work without install.sh.
            if Bundle.main.bundleURL.path == "/Applications/Social Clipper.app" {
                let launcher = fm.homeDirectoryForCurrentUser.appendingPathComponent(
                    "Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/Social Clipper.lua")
                if !fm.fileExists(atPath: launcher.path) {
                    do {
                        try fm.createDirectory(at: launcher.deletingLastPathComponent(), withIntermediateDirectories: true)
                        try fm.copyItem(at: resources.appendingPathComponent("Social Clipper.lua"), to: launcher)
                    } catch {
                        NSLog("Could not add the optional Resolve launcher: %@", error.localizedDescription)
                    }
                }
            }
            #endif
            buildMenu(lang: effectiveLang())
            let page=root.appendingPathComponent("studio.html")
            try Data(contentsOf:resources.appendingPathComponent("studio.html")).write(to:page,options:.atomic)
            let fonts=root.appendingPathComponent("Fonts")
            try fm.createDirectory(at:fonts,withIntermediateDirectories:true)
            for name in ["Michroma-Regular.ttf","SchibstedGrotesk-Variable.ttf"] {
                let font=resources.appendingPathComponent("Fonts").appendingPathComponent(name)
                try Data(contentsOf:font).write(to:fonts.appendingPathComponent(name),options:.atomic)
            }
            let cfg=WKWebViewConfiguration()
            cfg.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"studio")
            cfg.setURLSchemeHandler(PreviewSound(),forURLScheme:PreviewSound.scheme)
            cfg.setURLSchemeHandler(CaptionFrames(self),forURLScheme:CaptionFrames.scheme)
            cfg.mediaTypesRequiringUserActionForPlayback=[]
            cfg.preferences.tabFocusesLinks=true
            web=WKWebView(frame:.zero,configuration:cfg)
            web.navigationDelegate=self
            win=NSWindow(contentRect:NSRect(x:0,y:0,width:1080,height:760),styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
            win.title="Social Clipper"
            win.minSize=NSSize(width:800,height:640)
            win.appearance=NSAppearance(named:.darkAqua)
            win.contentView=web
            win.delegate=self
            reportProgress={ [weak self] fraction in
                DispatchQueue.main.async { self?.web.evaluateJavaScript("bridgeProgress(\(fraction))") }
            }
            win.center()
            win.makeKeyAndOrderFront(nil)
            app.activate(ignoringOtherApps:true)
            web.loadFileURL(page,allowingReadAccessTo:root)
        }catch{NSAlert(error:error).runModal();app.terminate(nil)}
    }
    func webView(_ view:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        let url = action.request.url
        decisionHandler((url?.isFileURL == true && url?.path == root.appendingPathComponent("studio.html").path) ? .allow : .cancel)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    // Ask before the window disappears, so declining keeps it open.
    func windowShouldClose(_ sender: NSWindow) -> Bool { app.terminate(nil); return false }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard web != nil else { return .terminateNow }
        encoderLock.lock(); let encoding = encoder != nil; encoderLock.unlock()
        if encoding || jobs.running {
            let alert = NSAlert()
            alert.messageText = localized("Social Clipper is still working", "Social Clipper sigue trabajando")
            alert.informativeText = localized("Quitting now stops the current clip or export. Your edits are saved.",
                                              "Si sales ahora, se detendrá el clip o la exportación en curso. Tus cambios se guardan.")
            alert.addButton(withTitle: localized("Keep Working", "Seguir"))
            alert.addButton(withTitle: localized("Quit", "Salir"))
            if alert.runModal() == .alertFirstButtonReturn { return .terminateCancel }
        }
        jobs.close()
        var replied = false
        let quit = { if !replied { replied = true; app.reply(toApplicationShouldTerminate: true) } }
        // Runs after the stopped job has rolled back, then writes any edit still waiting to save.
        queue.async {
            self.cleanupEncoder(removeMovie: true)
            DispatchQueue.main.async {
                self.web.callAsyncJavaScript("return await flushSave()", in: nil, in: .page) { _ in quit() }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + jobs.grace + 4) { quit() }
        return .terminateLater
    }
    func applicationWillTerminate(_ note:Notification) {
        cleanupEncoder(removeMovie: true)
    }
    func draft() throws -> URL {
        guard let ids = meta["id"] as? [String], ids.count >= 2, let key = meta["key"] as? String else {
            throw Failure(localized("Reload your timeline.", "Recarga tu línea de tiempo."))
        }
        return root.appendingPathComponent("Drafts/\(key)/\(ids[1]).json")
    }
    func cleanupEncoder(removeMovie: Bool) {
        encoderLock.lock()
        let p = pipe; pipe = nil
        let job = encoder, exit = encoderExit; encoder = nil; encoderExit = nil
        let mov = movie
        if removeMovie { movie = root }
        encoderLock.unlock()

        p?.fileHandleForWriting.closeFile()
        if let job = job {
            if job.isRunning { job.terminate() }
            exit?.wait()
        }
        if removeMovie, mov != root {
            try? fm.removeItem(at: mov)
        }
    }
    func addFrames(_ rgba: Data?, count n: Int) throws {
        encoderLock.lock()
        let handle = pipe?.fileHandleForWriting
        encoderLock.unlock()
        guard let rgba, rgba.count == frameBytes, let handle else {
            throw Failure(localized("Cannot read caption frame.", "No se pudo leer el fotograma del subtítulo."))
        }
        let repeats=max(1,min(600,n))
        for _ in 0..<repeats {try handle.write(contentsOf:rgba)}
        count+=repeats
    }
    func run(_ m:Dict) throws -> Any {
        if let action = m["action"] as? String {
            if action == "getConfig" { return configPayload() }
            if action == "setConfig" { return try updateConfig(m) }
            if action == "openExportDir" {
                let raw = (m["path"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                let dir = raw.isEmpty ? readStoredConfig().exportDir : (raw as NSString).expandingTildeInPath
                let url = URL(fileURLWithPath: dir)
                try? fm.createDirectory(at: url, withIntermediateDirectories: true)
                DispatchQueue.main.async { NSWorkspace.shared.open(url) }
                return true
            }
            if action == "list" { return try bridge("list", m) }
            if action == "reveal" {
                if let url = latest {
                    DispatchQueue.main.async{NSWorkspace.shared.activateFileViewerSelecting([url])}
                    return true
                }
                return false
            }
            if action == "cancel" {
                cleanupEncoder(removeMovie: true)
                return true
            }
            if action == "media" || action == "trashMedia" {
                return try reelMedia(open: meta["render"] as? String, trashing: action == "media" ? [] : m["names"] as? [String] ?? [])
            }
            if action == "revealMedia" {
                let files = (m["names"] as? [String] ?? []).map { root.appendingPathComponent(($0 as NSString).lastPathComponent) }
                    .filter { fm.fileExists(atPath: $0.path) }
                if !files.isEmpty { DispatchQueue.main.async { NSWorkspace.shared.activateFileViewerSelecting(files) } }
                return !files.isEmpty
            }
            if action == "storage" || action == "clearStorage" {
                let files = rebuildableFiles(excluding: meta["key"] as? String,
                                             range: (meta["range"] as? Dict)?["file"] as? String)
                if action == "clearStorage" { for file in files { try fm.removeItem(at: file) }; return 0 }
                return files.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
            }
            if ["marks","load"].contains(action) {
                meta=try bridge(action,m)
                let draftURL = try draft()
                let legacy=draftURL.deletingLastPathComponent().appendingPathComponent("edits.json")
                if meta["saved"]==nil,let data=try? Data(contentsOf:legacy){meta["saved"]=try? JSONSerialization.jsonObject(with:data)}
                if let data=try? Data(contentsOf:draftURL),let local=try? JSONSerialization.jsonObject(with:data) as? NSDictionary {
                    meta["pending"] = !local.isEqual(meta["saved"] as? NSDictionary ?? NSDictionary())
                    meta["saved"]=local
                }
                return meta
            }
        }
        guard let w=meta["w"] as? Int,let h=meta["h"] as? Int,let fps=meta["fps"] as? Double,let frames=meta["frames"] as? Int else {
            throw Failure(localized("Reload your timeline.", "Recarga tu línea de tiempo."))
        }
        switch m["action"] as? String {
        case "checkSpace":
            let dir = readStoredConfig().exportDir
            let need = spaceEstimate(frames: frames, fps: fps, w: w, h: h, captions: m["captions"] as? Bool == true,
                                     timeline: m["timeline"] as? Bool == true, video: m["video"] as? Bool == true,
                                     codec: m["codec"] as? String ?? "", rate: m["rate"] as? Int ?? 0)
            try requireSpace([(volume(for: root.path), need.0), (volume(for: dir), need.1)])
        case "transcribe":
            var info=meta
            for key in ["words","video","saved"] {info.removeValue(forKey:key)}
            info["op"]=m["op"]
            let result=try bridge("transcribe",info)
            meta["words"]=result["words"]
            return result
        case "export":
            var info=meta
            info["op"]=m["op"]
            for key in ["words","video","saved"] {info.removeValue(forKey:key)}
            for key in ["filename","codec","rate"] {info[key]=m[key]}
            let cfg = readStoredConfig()
            let chosen = (m["exportDir"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            info["exportDir"] = chosen.isEmpty ? cfg.exportDir : (chosen as NSString).expandingTildeInPath
            let result=try bridge("export",info)
            if let file=result["file"] as? String {latest=URL(fileURLWithPath:file)}
            return result
        case "save":
            if let reqKey = m["key"] as? String, let curKey = meta["key"] as? String, reqKey != curKey { return false }
            if let reqId = m["id"] as? [String], let curId = meta["id"] as? [String], reqId != curId { return false }
            if let edits=m["edits"] as? Dict {try json(edits).write(to:try draft(),options:.atomic)}
        case "begin":
            cleanupEncoder(removeMovie: true)
            let job=Process(), input=Pipe()
            let id=UUID().uuidString.prefix(8)
            let targetMovie=root.appendingPathComponent("Captions-\(id).mov")
            let rate=exactRate(fps)
            job.executableURL=resources.appendingPathComponent("runtime/bin/ffmpeg")
            let fileOnly = m["fileOnly"] as? Bool == true
            // The page draws on a centered strip for presets or the full frame for free placement.
            // It only sends the rows that captions can reach.
            guard let strip=m["height"] as? Int,let first=m["top"] as? Int,let rows=m["rows"] as? Int,
                  rows>0,first>=0,first+rows<=strip,strip<=h else {
                throw Failure(localized("Cannot read caption frame.", "No se pudo leer el fotograma del subtítulo."))
            }
            let source=["-loglevel","error","-f","rawvideo","-pix_fmt","rgba","-s","\(w)x\(rows)","-framerate",rate,"-i","pipe:0"]
            let top=(h-strip)/2+first
            // Resolve needs a full-frame ProRes. Without -r, FFmpeg takes 120000/1001 for 120.
            job.arguments=source+(fileOnly ? ["-vf","pad=\(w):\(strip):0:\(first):color=black@0","-r",rate,"-pix_fmt","argb","-c:v","qtrle","-g","300",targetMovie.path] : ["-vf","format=rgba,pad=\(w):\(h):0:\(top):color=black@0,scale=out_color_matrix=bt709:out_range=tv,format=ayuv64le,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709","-r",rate,"-c:v","prores_videotoolbox","-profile:v","4444","-allow_sw","1",targetMovie.path])
            job.standardInput=input
            let exit=Exit(of:job)
            try job.run()
            encoderLock.lock()
            movie=targetMovie; encoder=job; encoderExit=exit; pipe=input; count=0; frameBytes=w*rows*4
            encoderLock.unlock()
        case "finish", "create":
            let isFinish = m["action"] as? String == "finish"
            var activeMovie = root
            if isFinish {
                encoderLock.lock()
                let job = encoder; let p = pipe; let exit = encoderExit; activeMovie = movie
                let okCount = (job != nil && count == frames)
                if okCount { encoder = nil; encoderExit = nil; pipe = nil }
                encoderLock.unlock()
                guard okCount, let job = job else {
                    cleanupEncoder(removeMovie: true)
                    throw Failure(localized("Incomplete overlay.", "Capa de subtítulos incompleta."))
                }
                p?.fileHandleForWriting.closeFile()
                exit?.wait()
                guard job.terminationStatus==0 else {
                    cleanupEncoder(removeMovie: true)
                    throw Failure(localized("Video encoding failed. Check free disk space.", "Error al codificar el vídeo. Comprueba el espacio libre en disco."))
                }
                // Detach from termination cleanup while Resolve apply owns it.
                encoderLock.lock()
                if movie == activeMovie { movie = root }
                encoderLock.unlock()
            }
            var payload=meta
            for key in ["words","video","saved"] {payload.removeValue(forKey:key)}
            if isFinish {payload["movie"]=activeMovie.path}
            payload["op"]=m["op"]
            payload["style"]=m["style"]
            payload["cuts"]=m["cuts"]
            payload["edits"]=m["edits"]
            if let timelineName=m["timelineName"] as? String {payload["timelineName"]=timelineName}
            if let options=m["fileOnly"] as? Dict {
                // This overlay is never imported into Resolve.
                defer { if isFinish, activeMovie != root { try? fm.removeItem(at: activeMovie) } }
                for key in ["filename","codec","rate"] {payload[key]=options[key]}
                payload["exportDir"]=readStoredConfig().exportDir
                payload["captionBand"] = isFinish && !((m["edits"] as? Dict)?["captionBox"] is Dict)
                let result=try bridge("fileOnly",payload)
                if let path=result["file"] as? String {latest=URL(fileURLWithPath:path)}
                return result
            }
            let result: Dict
            do {
                result = try bridge("apply", payload)
            } catch {
                let keep = (error as? Failure)?.keepMovie == true
                if isFinish, !keep, activeMovie != root { try? fm.removeItem(at: activeMovie) }
                throw error
            }
            for key in ["id","name","record","marked"] {meta[key]=result[key]}
            return result
        default:throw Failure(localized("Unknown action.", "Acción desconocida."))
        }
        return true
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void){
        guard let m=message.body as? Dict,message.frameInfo.isMainFrame else {replyHandler(nil,"Invalid request");return}
        // The queue is busy with the job being cancelled.
        if m["action"] as? String == "cancelJob" {
            if let op = m["op"] as? String { jobs.cancel(op: op) }
            replyHandler(true, nil)
            return
        }
        if m["action"] as? String == "soundDelay" { replyHandler(defaultOutputLatencyMs(), nil); return }
        if m["action"] as? String == "chooseExportDir" {
            DispatchQueue.main.async {
                let panel = NSOpenPanel()
                panel.canChooseFiles = false
                panel.canChooseDirectories = true
                panel.canCreateDirectories = true
                panel.allowsMultipleSelection = false
                panel.prompt = localized("Choose", "Elegir")
                panel.message = localized("Choose where exported Reels will be saved.", "Elige dónde se guardarán los Reels exportados.")
                let current = readStoredConfig().exportDir
                panel.directoryURL = URL(fileURLWithPath: current)
                panel.beginSheetModal(for: self.win) { response in
                    if response == .OK, let url = panel.url {
                        queue.async {
                            do {
                                let updated = try self.updateConfig(["exportDir": url.path])
                                DispatchQueue.main.async { replyHandler(updated, nil) }
                            } catch {
                                let msg = error.localizedDescription
                                DispatchQueue.main.async { replyHandler(nil, msg) }
                            }
                        }
                    } else {
                        replyHandler(["cancelled": true], nil)
                    }
                }
            }
            return
        }
        queue.async{
            do{let result=try self.run(m);DispatchQueue.main.async{replyHandler(result,nil)}}
            catch{let e=error.localizedDescription;DispatchQueue.main.async{replyHandler(nil,e)}}
        }
    }
}
#if VERIFICATION
runProbe()
#else
let delegate=Studio()
app.delegate=delegate
app.setActivationPolicy(.regular)
buildMenu(lang: effectiveLang())
app.run()

#endif
