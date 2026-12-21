import AppKit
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

func readStoredConfig() -> (language: String, exportDir: String, allowSplit: Bool, saveTimeline: Bool, exportVideo: Bool, styleIndex: Int, styleSize: String, stylePos: String, styleColor: String, previewPct: Double, dockHeight: Double) {
    var language = "auto"
    var exportDir = defaultExportDir
    var allowSplit = true
    var saveTimeline = true
    var exportVideo = true
    var styleIndex = 0
    var styleSize = ".081"
    var stylePos = ".65"
    var styleColor = ""
    var previewPct = 35.0
    var dockHeight = 156.0
    if let data = try? Data(contentsOf: configURL),
       let obj = try? JSONSerialization.jsonObject(with: data) as? Dict {
        if let l = obj["language"] as? String, ["auto", "en", "es"].contains(l) { language = l }
        if let sp = obj["allowSplit"] as? Bool { allowSplit = sp }
        if let st = obj["saveTimeline"] as? Bool { saveTimeline = st }
        if let ev = obj["exportVideo"] as? Bool { exportVideo = ev }
        if let si = obj["styleIndex"] as? Int, si >= 0, si < captionStyleCount { styleIndex = si }
        if let ss = obj["styleSize"] as? String, [".066", ".081", ".1"].contains(ss) { styleSize = ss }
        if let spos = obj["stylePos"] as? String, [".42", ".54", ".65"].contains(spos) { stylePos = spos }
        if let sc = obj["styleColor"] as? String, isValidHexColor(sc) { styleColor = sc }
        if let pp = obj["previewPct"] as? Double { previewPct = max(20.0, min(65.0, pp)) }
        if let dh = obj["dockHeight"] as? Double { dockHeight = max(135.0, min(420.0, dh)) }
        if let dir = obj["exportDir"] as? String {
            let trimmed = dir.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { exportDir = (trimmed as NSString).expandingTildeInPath }
        }
    }
    return (language, exportDir, allowSplit, saveTimeline, exportVideo, styleIndex, styleSize, stylePos, styleColor, previewPct, dockHeight)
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
func json(_ obj:Any) throws -> Data {try JSONSerialization.data(withJSONObject:obj)}
func bridge(_ action:String, _ args:Dict = [:]) throws -> Dict {
    #if VERIFICATION
    return try fixtureBridge(action, args)
    #else
    var payload = args
    if payload["lang"] == nil { payload["lang"] = effectiveLang() }
    let job=Process(), input=Pipe(), output=Pipe()
    job.executableURL=resources.appendingPathComponent("runtime/bin/python3")
    job.arguments=["-E","-s","-S","-B",resources.appendingPathComponent("bridge.py").path,action]
    job.standardInput=input
    job.standardOutput=output
    try job.run()
    defer {
        if job.isRunning { job.terminate() }
        job.waitUntilExit()
    }
    do {
        try input.fileHandleForWriting.write(contentsOf:json(payload))
        input.fileHandleForWriting.closeFile()
    } catch {
        input.fileHandleForWriting.closeFile()
        throw error
    }
    let bytes=output.fileHandleForReading.readDataToEndOfFile()
    job.waitUntilExit()
    guard let d = (try? JSONSerialization.jsonObject(with: bytes)) as? Dict else {
        throw Failure(localized("Resolve did not respond.", "Resolve no respondió."), keepMovie: action == "apply")
    }
    if let e=d["error"] as? String {throw Failure(e, keepMovie: (d["keepMovie"] as? Bool) == true)}
    return d
    #endif
}

class Studio:NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var win:NSWindow!
    var web:WKWebView!
    let encoderLock = NSLock()
    var meta=Dict(), encoder:Process?, pipe:Pipe?, count=0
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
        if let ss = patch["styleSize"] as? String, [".066", ".081", ".1"].contains(ss) { cfg.styleSize = ss }
        if let spos = patch["stylePos"] as? String, [".42", ".54", ".65"].contains(spos) { cfg.stylePos = spos }
        if let sc = patch["styleColor"] as? String, isValidHexColor(sc) { cfg.styleColor = sc }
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
            cfg.mediaTypesRequiringUserActionForPlayback=[]
            web=WKWebView(frame:.zero,configuration:cfg)
            web.navigationDelegate=self
            win=NSWindow(contentRect:NSRect(x:0,y:0,width:1080,height:760),styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
            win.title="Social Clipper"
            win.minSize=NSSize(width:800,height:640)
            win.appearance=NSAppearance(named:.darkAqua)
            win.contentView=web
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
        let job = encoder; encoder = nil
        let mov = movie
        if removeMovie { movie = root }
        encoderLock.unlock()

        p?.fileHandleForWriting.closeFile()
        if let job = job {
            if job.isRunning { job.terminate() }
            job.waitUntilExit()
        }
        if removeMovie, mov != root {
            try? fm.removeItem(at: mov)
        }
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
            if action == "list" { return try bridge("list") }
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
        case "export":
            var info=meta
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
            let rate=[23.976:"24000/1001",29.97:"30000/1001",59.94:"60000/1001"][fps] ?? String(fps)
            job.executableURL=resources.appendingPathComponent("runtime/bin/ffmpeg")
            job.arguments=["-loglevel","error","-f","image2pipe","-framerate",rate,"-vcodec","png","-i","pipe:0","-vf","format=rgba,pad=\(w):\(h):0:\(h/4):color=black@0,scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709","-c:v","prores_ks","-profile:v","4","-alpha_bits","16","-vendor","apl0",targetMovie.path]
            job.standardInput=input
            try job.run()
            encoderLock.lock()
            movie=targetMovie; encoder=job; pipe=input; count=0
            encoderLock.unlock()
        case "frame":
            encoderLock.lock()
            let handle = pipe?.fileHandleForWriting
            encoderLock.unlock()
            guard let str=m["png"] as? String,let data=Data(base64Encoded:str),let handle=handle else {
                throw Failure(localized("Cannot read caption frame.", "No se pudo leer el fotograma del subtítulo."))
            }
            try handle.write(contentsOf:data)
            count+=1
        case "finish", "create":
            let isFinish = m["action"] as? String == "finish"
            var activeMovie = root
            if isFinish {
                encoderLock.lock()
                let job = encoder; let p = pipe; activeMovie = movie
                let okCount = (job != nil && count == frames)
                if okCount { encoder = nil; pipe = nil }
                encoderLock.unlock()
                guard okCount, let job = job else {
                    cleanupEncoder(removeMovie: true)
                    throw Failure(localized("Incomplete overlay.", "Capa de subtítulos incompleta."))
                }
                p?.fileHandleForWriting.closeFile()
                job.waitUntilExit()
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
            payload["style"]=m["style"]
            payload["cuts"]=m["cuts"]
            payload["edits"]=m["edits"]
            if let timelineName=m["timelineName"] as? String {payload["timelineName"]=timelineName}
            if let options=m["fileOnly"] as? Dict {
                // This overlay is never imported into Resolve.
                defer { if isFinish, activeMovie != root { try? fm.removeItem(at: activeMovie) } }
                for key in ["filename","codec","rate"] {payload[key]=options[key]}
                payload["exportDir"]=readStoredConfig().exportDir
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
