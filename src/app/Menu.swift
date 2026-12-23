import AppKit
#if !VERIFICATION
import Sparkle
let updates = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: nil, userDriverDelegate: nil)
#endif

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
