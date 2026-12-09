import AppKit
import WebKit

/// A second window on the same document. WebKit keeps the original camera,
/// scene and input handlers when the viewport element changes documents.
final class ViewportWindow: NSObject, NSWindowDelegate, WKUIDelegate {
    let web: WKWebView
    let window: NSWindow
    private let didClose: (ViewportWindow) -> Void
    private var closing = false
    private var observedTitle:NSKeyValueObservation?

    init(configuration: WKWebViewConfiguration, near parent: NSWindow, features:WKWindowFeatures, didClose: @escaping (ViewportWindow) -> Void) {
        self.didClose = didClose
        web = WKWebView(frame: .zero, configuration: configuration)
        let available=parent.screen?.visibleFrame ?? parent.frame
        let width=min(available.width,max(160,features.width?.doubleValue ?? 640))
        let height=min(available.height,max(110,features.height?.doubleValue ?? 480))
        let rect=NSRect(x:parent.frame.midX-width/2,y:parent.frame.midY-height/2,width:width,height:height)
        window = NSWindow(contentRect: rect,
                          styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        super.init()
        window.isReleasedWhenClosed = false
        window.title = "Vista — Traça CAD"
        window.minSize = NSSize(width: 160, height: 110)
        window.contentView = web
        window.delegate = self
        web.uiDelegate = self
        observedTitle=web.observe(\.title, options:[.new]) { [weak self] web,_ in
            if let name=web.title,!name.isEmpty{self?.window.title=name}
        }
        window.makeKeyAndOrderFront(nil)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard !closing else { return true }
        closing = true
        // Keep the web document alive until its viewport has been docked.
        web.evaluateJavaScript("window.dispatchEvent(new Event('pagehide'))") { [weak self] _, _ in
            self?.window.close()
        }
        return false
    }

    func webViewDidClose(_ webView: WKWebView) {
        closing = true
        window.close()
    }

    func windowWillClose(_ notification: Notification) {
        didClose(self)
    }
}
