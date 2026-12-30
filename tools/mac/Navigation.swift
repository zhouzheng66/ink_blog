import AppKit
import WebKit

extension Studio: WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.webView === editor, message.frameInfo.isMainFrame,
              let raw = message.body as? String, let url = URL(string: raw) else { return }
        showPreview(url)
    }

    func showPreview(_ url: URL) {
        guard url.scheme == "http", url.host == "127.0.0.1",
              [Installation.blog, Installation.preview, Installation.wall].contains(url.port ?? 0) else { return }
        if preview == nil {
            let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1040, height: 740),
                                 styleMask: [.titled, .closable, .miniaturizable, .resizable],
                                 backing: .buffered, defer: false)
            panel.isReleasedWhenClosed = false
            panel.center()
            panel.setFrameAutosaveName("Preview")
            let view = WKWebView()
            view.navigationDelegate = self
            view.allowsBackForwardNavigationGestures = true
            panel.contentView = view
            preview = panel
        }
        preview?.title = url.port == Installation.wall ? "像素墙" : "博客预览"
        preview?.makeKeyAndOrderFront(nil)
        (preview?.contentView as? WKWebView)?.load(URLRequest(url: url))
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler decide: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decide(.cancel) }
        if view === editor && (!ready || action.navigationType == .reload) && url == studioURL {
            return decide(.allow)
        }
        if url.host == "127.0.0.1" && url.scheme == "http" {
            if url.port == Installation.studio {
                if view === editor, action.targetFrame?.isMainFrame == false, url.path.hasPrefix("/demo/") || url.path == "/demo" {
                    return decide(.allow)
                }
                window.makeKeyAndOrderFront(nil)
                if view !== editor, url.fragment == "album" {
                    editor.evaluateJavaScript("document.getElementById('album-settings')?.click()")
                }
                if view !== editor, url.fragment == "projects" {
                    editor.evaluateJavaScript("document.getElementById('projects')?.click()")
                }
            } else if view !== editor && action.targetFrame != nil {
                return decide(.allow)
            } else {
                showPreview(url)
            }
        } else if action.navigationType == .linkActivated,
                  ["https", "http", "mailto"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
        }
        decide(.cancel)
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        guard view === editor else {
            preview?.title = view.title ?? "博客预览"
            return
        }
        window.contentView = editor
        window.makeFirstResponder(editor)
        ready = true
        #if SMOKE
        runSmokeTest()
        #endif
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        if view === editor { failed(error.localizedDescription) }
        else { NSAlert(error: error).runModal() }
    }

    func webView(_ view: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.image, .json]
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }
}
