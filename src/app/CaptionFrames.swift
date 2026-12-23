import WebKit

/// Receives caption pictures as raw RGBA rows. Script messages cannot carry binary data,
/// and compressing each picture to PNG took most of an export.
final class CaptionFrames: NSObject, WKURLSchemeHandler {
    static let scheme = "captionframes"
    private weak var studio: Studio?
    private var active = Set<ObjectIdentifier>()
    init(_ studio: Studio) { self.studio = studio }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task), url = task.request.url!, body = task.request.httpBody
        let count = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "count" }?.value.flatMap(Int.init)
        active.insert(id)
        queue.async {
            var problem = ""
            do { try self.studio?.addFrames(body, count: count ?? 1) } catch { problem = error.localizedDescription }
            DispatchQueue.main.async {
                // WebKit raises an exception if a stopped task gets a reply.
                guard self.active.remove(id) != nil else { return }
                task.didReceive(HTTPURLResponse(url: url, statusCode: problem.isEmpty ? 200 : 500, httpVersion: nil, headerFields: [
                    "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*"])!)
                task.didReceive(Data(problem.utf8))
                task.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { active.remove(ObjectIdentifier(task)) }
}
