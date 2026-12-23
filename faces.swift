import Foundation
import AVFoundation
import Vision
import Accelerate

guard CommandLine.arguments.count > 1 else { exit(1) }
let path = CommandLine.arguments[1]
let asset = AVURLAsset(url: URL(fileURLWithPath: path))
let sampleRate = 15.0

func extractAudioFeatures(asset: AVAsset, count: Int) -> [[Double]] {
    guard count > 0, let audioTrack = asset.tracks(withMediaType: .audio).first else { return [] }
    guard let reader = try? AVAssetReader(asset: asset) else { return [] }
    let pcmRate = 16000.0
    let settings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: pcmRate,
        AVNumberOfChannelsKey: 1,
        AVLinearPCMBitDepthKey: 32,
        AVLinearPCMIsFloatKey: true,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false
    ]
    let output = AVAssetReaderTrackOutput(track: audioTrack, outputSettings: settings)
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { return [] }
    reader.add(output)
    guard reader.startReading() else { return [] }

    var samples = [Float]()
    samples.reserveCapacity(Int(Double(count) / sampleRate * pcmRate) + 4096)
    var chunk = [Float]()
    while let sb = output.copyNextSampleBuffer() {
        guard let block = CMSampleBufferGetDataBuffer(sb) else { continue }
        let totalLen = CMBlockBufferGetDataLength(block)
        let n = totalLen / MemoryLayout<Float>.size
        guard n > 0 else { continue }
        let byteCount = n * MemoryLayout<Float>.size
        if chunk.count < n { chunk = [Float](repeating: 0, count: n) }
        let status = chunk.withUnsafeMutableBytes { dst -> OSStatus in
            guard let base = dst.baseAddress else { return kCMBlockBufferBadPointerParameterErr }
            return CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: byteCount, destination: base)
        }
        if status == kCMBlockBufferNoErr {
            samples.append(contentsOf: chunk.prefix(n))
        }
    }
    guard samples.count >= 512 else { return [] }

    // FFT setup (512 samples = 32ms at 16kHz)
    let nFFT = 512
    let half = nFFT / 2
    let log2n = vDSP_Length(9)
    guard let fft = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2)) else { return [] }
    defer { vDSP_destroy_fftsetup(fft) }

    var window = [Float](repeating: 0, count: nFFT)
    vDSP_hann_window(&window, vDSP_Length(nFFT), Int32(vDSP_HANN_NORM))

    // 26 Mel triangular filters from 100 Hz to 7600 Hz
    func hzToMel(_ f: Double) -> Double { 2595.0 * log10(1.0 + f / 700.0) }
    func melToHz(_ m: Double) -> Double { 700.0 * (pow(10.0, m / 2595.0) - 1.0) }
    let nFilters = 26
    let mLow = hzToMel(100.0), mHigh = hzToMel(7600.0)
    var bins = [Int]()
    for i in 0..<(nFilters + 2) {
        let m = mLow + Double(i) * (mHigh - mLow) / Double(nFilters + 1)
        let f = melToHz(m)
        bins.append(max(0, min(half - 1, Int(floor((Double(nFFT) + 1.0) * f / pcmRate)))))
    }
    var filters = [[Double]](repeating: [Double](repeating: 0, count: half), count: nFilters)
    for fIdx in 0..<nFilters {
        let left = bins[fIdx], center = bins[fIdx + 1], right = bins[fIdx + 2]
        if center > left {
            for k in left..<center { filters[fIdx][k] = Double(k - left) / Double(center - left) }
        }
        if right > center {
            for k in center..<right { filters[fIdx][k] = Double(right - k) / Double(right - center) }
        }
    }

    // DCT-II basis for MFCC 1..12
    let nCep = 12
    var dct = [[Double]](repeating: [Double](repeating: 0, count: nFilters), count: nCep)
    let scale = sqrt(2.0 / Double(nFilters))
    for c in 0..<nCep {
        let k = Double(c + 1)
        for m in 0..<nFilters {
            dct[c][m] = scale * cos(Double.pi * k * (Double(m) + 0.5) / Double(nFilters))
        }
    }

    // Speech band bins: 250 Hz .. 3500 Hz
    let speechLo = max(1, Int(floor(250.0 * Double(nFFT) / pcmRate)))
    let speechHi = min(half - 1, Int(ceil(3500.0 * Double(nFFT) / pcmRate)))

    var real = [Float](repeating: 0, count: half)
    var imag = [Float](repeating: 0, count: half)
    var mags = [Float](repeating: 0, count: half)
    var frame = [Float](repeating: 0, count: nFFT)

    var out = [[Double]]()
    out.reserveCapacity(count)

    for i in 0..<count {
        let center = Int((Double(i) + 0.5) / sampleRate * pcmRate)
        let start = center - half
        for j in 0..<nFFT {
            let idx = start + j
            let s: Float = (idx >= 0 && idx < samples.count) ? samples[idx] : 0
            // Mild pre-emphasis (0.97)
            let prev: Float = (idx - 1 >= 0 && idx - 1 < samples.count) ? samples[idx - 1] : 0
            frame[j] = (s - 0.97 * prev) * window[j]
        }

        real.withUnsafeMutableBufferPointer { rBuf in
            imag.withUnsafeMutableBufferPointer { iBuf in
                var split = DSPSplitComplex(realp: rBuf.baseAddress!, imagp: iBuf.baseAddress!)
                frame.withUnsafeBufferPointer { fBuf in
                    fBuf.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: half) { cPtr in
                        vDSP_ctoz(cPtr, 2, &split, 1, vDSP_Length(half))
                    }
                }
                vDSP_fft_zrip(fft, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                vDSP_zvmags(&split, 1, &mags, 1, vDSP_Length(half))
            }
        }

        // Speech band log-energy
        var bandPower = 0.0
        for b in speechLo...speechHi { bandPower += Double(mags[b]) }
        let speechEnergy = log(1e-8 + bandPower / Double(speechHi - speechLo + 1))

        // Log Mel energies
        var melLog = [Double](repeating: 0, count: nFilters)
        for fIdx in 0..<nFilters {
            var e = 0.0
            let flt = filters[fIdx]
            let left = bins[fIdx], right = bins[fIdx + 2]
            if right > left {
                for k in left..<right { e += Double(mags[k]) * flt[k] }
            }
            melLog[fIdx] = log(1e-8 + e)
        }

        var row = [Double]()
        row.reserveCapacity(1 + nCep)
        row.append((speechEnergy * 1000.0).rounded() / 1000.0)
        for c in 0..<nCep {
            var val = 0.0
            let basis = dct[c]
            for m in 0..<nFilters { val += basis[m] * melLog[m] }
            row.append((val * 1000.0).rounded() / 1000.0)
        }
        out.append(row)
    }
    return out
}

let reader = try AVAssetReader(asset: asset)
guard let track = asset.tracks(withMediaType: .video).first else { exit(1) }
let output = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
guard reader.canAdd(output) else { exit(1) }
reader.add(output)
guard reader.startReading() else { exit(1) }

var rows = [[[Double]]]()
var next = 0.0
let step = 1.0 / sampleRate

func faces(in img: CVPixelBuffer) -> [[Double]] {
    autoreleasepool {
        let req = VNDetectFaceLandmarksRequest()
        req.revision = VNDetectFaceLandmarksRequestRevision3
        try? VNImageRequestHandler(cvPixelBuffer: img).perform([req])
        var row = [[Double]]()
        for face in req.results ?? [] {
            let b = face.boundingBox
            guard b.width > 0.042, let l = face.landmarks, let inner = l.innerLips, let outer = l.outerLips else { continue }
            func span(_ region: VNFaceLandmarkRegion2D) -> (Double, Double) {
                let pts = region.normalizedPoints
                guard !pts.isEmpty else { return (0.0, 0.0) }
                var minX = Double.infinity, maxX = -Double.infinity
                var minY = Double.infinity, maxY = -Double.infinity
                for p in pts {
                    let x = Double(p.x), y = Double(p.y)
                    if x < minX { minX = x }; if x > maxX { maxX = x }
                    if y < minY { minY = y }; if y > maxY { maxY = y }
                }
                return (maxX - minX, maxY - minY)
            }
            let (_, innerH) = span(inner)
            let (outerW, outerH) = span(outer)
            func r4(_ v: Double) -> Double { (v * 10000.0).rounded() / 10000.0 }
            row.append([r4(Double(b.midX)), r4(innerH), r4(outerH), r4(Double(b.width)), r4(outerW), r4(1.0 - Double(b.midY))])
        }
        return row
    }
}

// Vision nearly doubles its speed with a second image in flight. More do not help.
let slots = DispatchSemaphore(value: 2), lock = NSLock(), pending = DispatchGroup()
while let buffer = output.copyNextSampleBuffer() {
    let t = CMSampleBufferGetPresentationTimeStamp(buffer).seconds
    if t + 0.001 < next { continue }
    next += step
    guard let img = CMSampleBufferGetImageBuffer(buffer) else { continue }
    slots.wait()
    let i = lock.withLock { rows.append([]); return rows.count - 1 }
    DispatchQueue.global(qos: .userInitiated).async(group: pending) {
        let row = faces(in: img)
        lock.withLock { rows[i] = row }
        slots.signal()
    }
}
pending.wait()
guard reader.status == .completed else { exit(1) }

let audio = extractAudioFeatures(asset: asset, count: rows.count)
let payload: [String: Any] = ["rate": sampleRate, "faces": rows, "audio": audio]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: payload))
