import AVFoundation
import CoreAudio
import WebKit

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
