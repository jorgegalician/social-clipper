import AppKit

signal(SIGPIPE, SIG_IGN)
#if VERIFICATION
runProbe()
#else
let delegate=Studio()
app.delegate=delegate
app.setActivationPolicy(.regular)
buildMenu(lang: effectiveLang())
app.run()
#endif
