import Foundation

let captionStyleCount = 32
let configURL = root.appendingPathComponent("config.json")
let defaultExportDir = fm.homeDirectoryForCurrentUser.appendingPathComponent("Desktop").path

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

extension Studio {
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
}
