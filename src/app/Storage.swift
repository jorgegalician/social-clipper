import Foundation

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
