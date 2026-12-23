import AppKit

typealias Dict = [String:Any]
let fm = FileManager.default
#if VERIFICATION
let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
#else
let root = fm.homeDirectoryForCurrentUser.appendingPathComponent("Movies/Social Clipper")
#endif
let resources = Bundle.main.resourceURL!
let queue = DispatchQueue(label:"studio.render")
let app = NSApplication.shared

struct Failure: LocalizedError {
    let errorDescription: String?
    let keepMovie: Bool
    init(_ text:String, keepMovie: Bool = false){errorDescription=text; self.keepMovie=keepMovie}
}
// The page recognizes these instead of showing them as errors.
let cancelledReply = "SC_CANCELLED"
let forcedCancelReply = "SC_CANCELLED_FORCED"

func json(_ obj:Any) throws -> Data {try JSONSerialization.data(withJSONObject:obj)}
