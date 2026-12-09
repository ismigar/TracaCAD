import AppKit
import WebKit

final class WebPanel: NSViewController, WKNavigationDelegate {
    let browser: WKWebView
    let address = NSTextField()
    let status = NSTextField(labelWithString: "")
    let preferences: UserDefaults
    var closePanel: (() -> Void)?
    private var back: NSButton!
    private var forward: NSButton!
    private var loaded = false

    init(preferences: UserDefaults) {
        self.preferences = preferences
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        browser = WKWebView(frame: .zero, configuration: config)
        super.init(nibName: nil, bundle: nil)
        browser.navigationDelegate = self
    }
    required init?(coder: NSCoder) { return nil }
    private static func webURL(_ text: String?) -> URL? {
        guard let value=text?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else { return nil }
        let withScheme=value.contains("://") ? value : "https://" + value
        guard let u=URL(string: withScheme), ["http","https"].contains(u.scheme?.lowercased() ?? ""),
              u.host?.isEmpty==false, u.user==nil, u.password==nil else { return nil }
        return u
    }
    private func control(_ icon: String, _ name: String, _ action: Selector) -> NSButton {
        let button=NSButton(image: NSImage(systemSymbolName: icon, accessibilityDescription: name) ?? NSImage(),
                            target:self, action:action)
        button.toolTip=name; button.setAccessibilityLabel(name); button.bezelStyle = .texturedRounded
        return button
    }
    override func loadView() {
        view=NSView()
        back=control("chevron.left","Enrere",#selector(goBack))
        forward=control("chevron.right","Endavant",#selector(goForward))
        let buttons=NSStackView(views:[back,forward,control("arrow.clockwise","Torna a carregar",#selector(reloadPage)),
            control("house","Pàgina d’inici",#selector(home)),control("gearshape","Preferències del navegador",#selector(settings)),
            control("xmark","Tanca el navegador",#selector(close))])
        buttons.spacing=4
        address.placeholderString="Adreça web"; address.setAccessibilityLabel("Adreça web")
        address.target=self;address.action = #selector(visitAddress)
        status.font = .systemFont(ofSize:NSFont.smallSystemFontSize);status.lineBreakMode = .byTruncatingMiddle
        for item in [buttons as NSView,address,status,browser] { item.translatesAutoresizingMaskIntoConstraints=false;view.addSubview(item) }
        NSLayoutConstraint.activate([buttons.leadingAnchor.constraint(equalTo:view.leadingAnchor,constant:6),
            buttons.topAnchor.constraint(equalTo:view.topAnchor,constant:5),buttons.trailingAnchor.constraint(lessThanOrEqualTo:view.trailingAnchor,constant:-5),
            address.leadingAnchor.constraint(equalTo:view.leadingAnchor,constant:6),address.trailingAnchor.constraint(equalTo:view.trailingAnchor,constant:-6),
            address.topAnchor.constraint(equalTo:buttons.bottomAnchor,constant:5),status.topAnchor.constraint(equalTo:address.bottomAnchor,constant:2),
            status.leadingAnchor.constraint(equalTo:address.leadingAnchor),status.trailingAnchor.constraint(equalTo:address.trailingAnchor),
            browser.topAnchor.constraint(equalTo:status.bottomAnchor,constant:2),browser.leadingAnchor.constraint(equalTo:view.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo:view.trailingAnchor),browser.bottomAnchor.constraint(equalTo:view.bottomAnchor)])
        refreshButtons()
    }
    private var homeURL: URL? { Self.webURL(preferences.string(forKey:"traca.browser.home")) }
    func showPage() {
        _ = view
        if !loaded {
            loaded=true
            if let url=Self.webURL(preferences.string(forKey:"traca.browser.last")) ?? homeURL { visit(url) }
        }
    }
    private func visit(_ url:URL) { address.stringValue=url.absoluteString; browser.load(URLRequest(url:url)) }
    @objc private func visitAddress() {
        guard let url=Self.webURL(address.stringValue) else { status.stringValue="Introdueix una adreça HTTP o HTTPS.";return }
        visit(url)
    }
    @objc private func goBack() { if browser.canGoBack { browser.goBack() } }
    @objc private func goForward() { if browser.canGoForward { browser.goForward() } }
    @objc private func reloadPage() { if browser.url==nil { visitAddress() } else { browser.reload() } }
    @objc private func home() { if let url=homeURL { visit(url) } else { status.stringValue="Tria una pàgina d’inici o escriu-ne l’adreça." } }
    @objc private func close() { closePanel?() }
    @objc private func settings(_ sender:NSButton) {
        let menu=NSMenu()
        let current=menu.addItem(withTitle:"Fes servir la pàgina actual com a inici",action:#selector(useCurrentHome),keyEquivalent:"")
        current.target=self;current.isEnabled=browser.url != nil
        menu.addItem(withTitle:"Restaura la pàgina d’inici",action:#selector(restoreHome),keyEquivalent:"").target=self
        menu.popUp(positioning:nil,at:NSPoint(x:0,y:sender.bounds.maxY),in:sender)
    }
    @objc private func useCurrentHome() { if let url=browser.url {preferences.set(url.absoluteString,forKey:"traca.browser.home")} }
    @objc private func restoreHome() { preferences.removeObject(forKey:"traca.browser.home") }
    private func refreshButtons() {back?.isEnabled=browser.canGoBack;forward?.isEnabled=browser.canGoForward}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        guard let url=action.request.url, ["http","https"].contains(url.scheme?.lowercased() ?? ""),
              url.host?.isEmpty==false else { decisionHandler(.cancel);return }
        if action.targetFrame==nil {decisionHandler(.cancel);visit(url);return}
        decisionHandler(.allow)
    }
    func webView(_ webView:WKWebView,didStartProvisionalNavigation navigation:WKNavigation!) {
        status.stringValue="Carregant…"; refreshButtons()
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        if let url=browser.url {address.stringValue=url.absoluteString;preferences.set(url.absoluteString,forKey:"traca.browser.last")}
        status.stringValue="";refreshButtons()
    }
    private func failed(_ error:Error) {
        if (error as NSError).code != NSURLErrorCancelled {status.stringValue=error.localizedDescription}
        refreshButtons()
    }
    func webView(_ webView:WKWebView,didFail navigation:WKNavigation!,withError error:Error) {failed(error)}
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) {failed(error)}
}
