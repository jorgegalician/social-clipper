import AppKit
import WebKit

class Studio:NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var win:NSWindow!
    var web:WKWebView!
    let encoderLock = NSLock()
    var meta=Dict(), encoder:Process?, encoderExit:Exit?, pipe:Pipe?, count=0, frameBytes=0
    var movie=root
    var latest:URL?

    @objc func undoClip(_ sender: Any) { web?.evaluateJavaScript("historyCommand(false)") }
    @objc func redoClip(_ sender: Any) { web?.evaluateJavaScript("historyCommand(true)") }

    func applicationDidFinishLaunching(_ note:Notification){
        do {
            try fm.createDirectory(at:root,withIntermediateDirectories:true)
            #if !VERIFICATION
            updates.startUpdater()
            // A Finder drag into Applications should work without scripts/install.sh.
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
