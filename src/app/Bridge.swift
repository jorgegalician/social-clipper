import Foundation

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
