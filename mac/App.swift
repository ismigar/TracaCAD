import AppKit
import CoreText
import WebKit
import UniformTypeIdentifiers

class EditorApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, NSMenuDelegate {
    let resources: URL
    let showWindow: Bool
    let extensionPreferences: UserDefaults
    let modelPasteboard: NSPasteboard
    let websiteDataStore: WKWebsiteDataStore
    var window: NSWindow!
    var web: WKWebView!
    private var browserPanel: WebPanel?
    private var browserItem: NSSplitViewItem?
    private weak var safeFrameMenuItem: NSMenuItem?
    private var sunMenuItems = [NSMenuItem]()
    private weak var browserToggleMenuItem: NSMenuItem?
    private var browserVisibility: NSKeyValueObservation?
    private var viewportWindows = [ViewportWindow]()
    private let documentTitle = NSPopUpButton(frame:.zero, pullsDown:true)
    lazy var linkedModels20=LinkedModelBridge20(resources:resources)
    private var linkedAnchor20:URL?
    private var linkedToken20:String?
    private let viewportTextureQueue=DispatchQueue(label:"local.tracacad.viewport-textures",qos:.userInitiated)
    var currentFile: URL? {
        didSet {
            if ready && oldValue?.deletingLastPathComponent() != currentFile?.deletingLastPathComponent() {
                call("viewportTextureRootChanged")
            }
            guard let url=currentFile?.standardizedFileURL,url != linkedAnchor20 else { return }
            let old=linkedToken20
            let token=linkedModels20.files.open(url)
            linkedAnchor20=url;linkedToken20=token
            if let old,old != token { linkedModels20.files.release(old) }
            if ready { call("relocateLinkedBlocks20",[token]) }
        }
    }
    let workflowSession20 = UUID()
    lazy var renderer = CyclesRenderer(resources: resources)
    lazy var viewportRenderer=CyclesRenderer(resources:resources)
    private var batchID: String?
    private var alerterSound: NSSound?
    private let alerterSoundKey = "traca.alerterSoundBookmark"
    private var worksessionTokens: [String: URL] = [:]
    private var worksessionIndices: [String: Int] = [:]
    private var worksessionPath: URL?
    private var worksessionBaseline: Data?
    private var worksessionActiveIndex: Int?
    private var unresolvedWorksessionModels: [WorksessionFileCodec.ModelRecord] = []
    private var openingModelToken: String?
    private var worksessionCodec: WorksessionFileCodec {
        WorksessionFileCodec(helper: resources.deletingLastPathComponent().appendingPathComponent("Helpers/TracaWorksession"))
    }
    private static var documents:[ObjectIdentifier:EditorApp]=[:]
    private static weak var lastDocument:EditorApp?
    private var documentMenu:NSMenu?
    var documentShareProvider20:NSItemProvider?
    var documentSharePicker20:NSSharingServicePicker?
    private weak var windowList:NSMenu?
    var activeDocument:EditorApp? {
        func owner(of window:NSWindow?) -> EditorApp? {
            guard let window else {return nil}
            return EditorApp.documents[ObjectIdentifier(window)] ?? EditorApp.documents.values.first { document in
                document.viewportWindows.contains { $0.window === window }
            }
        }
        return owner(of:NSApp.keyWindow) ?? owner(of:NSApp.mainWindow) ?? EditorApp.lastDocument
            ?? NSApp.orderedWindows.lazy.compactMap { owner(of:$0) }.first
    }
    var dirty = false
    var ready = false
    var pendingFiles: [URL] = []
    var didBecomeReady: (() -> Void)?
    var loadFailed: ((String) -> Void)?
    private var closing = false
    var fileBusy = false {
        didSet { if !fileBusy { DispatchQueue.main.async { [weak self] in self?.openNextFile() } } }
    }
    private func openNextFile() {
        guard ready, !fileBusy, !pendingFiles.isEmpty else { return }
        showFile(pendingFiles.removeFirst())
    }

    init(resources: URL, extensionPreferences: UserDefaults = .standard, websiteDataStore: WKWebsiteDataStore = .default(), modelPasteboard: NSPasteboard = .general, showWindow: Bool = true) {
        self.showWindow = showWindow
        self.modelPasteboard = modelPasteboard
        self.resources = resources
        self.extensionPreferences = extensionPreferences
        self.websiteDataStore = websiteDataStore
    }

    var environmentMapDirectory: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Traça CAD Candidate/Entorns GH2", isDirectory: true)
    }
    func environmentMapScript() -> WKUserScript? {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .fileSizeKey, .isSymbolicLinkKey]
        guard let files = try? FileManager.default.contentsOfDirectory(at: environmentMapDirectory,
            includingPropertiesForKeys: Array(keys), options: [.skipsHiddenFiles]) else { return nil }
        var images = [String: String](), bytes = 0
        for file in files.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) where file.pathExtension.lowercased()=="png" {
            guard let info = try? file.resourceValues(forKeys: keys), info.isRegularFile==true,
                  info.isSymbolicLink != true, let size=info.fileSize, size <= 8_000_000, bytes+size <= 32_000_000,
                  let data=try? Data(contentsOf:file), data.starts(with:[137,80,78,71,13,10,26,10]) else { continue }
            images[file.lastPathComponent.lowercased()]="data:image/png;base64,"+data.base64EncodedString()
            bytes += size
        }
        guard !images.isEmpty, let json=try? JSONEncoder().encode(images), let text=String(data:json,encoding:.utf8) else { return nil }
        return WKUserScript(source:"globalThis.tracaEnvironmentMaps="+text, injectionTime:.atDocumentStart, forMainFrameOnly:true)
    }

    func applicationDidFinishLaunching(_ notification: Notification) { buildWindow() }
    private func buildWindow() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = websiteDataStore
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        if let maps=environmentMapScript() { configuration.userContentController.addUserScript(maps) }
        configuration.userContentController.add(self, name: "documentAction")
        configuration.userContentController.addScriptMessageHandler(HatchLibraryHandler(resources:resources),contentWorld:.page,name:"hatchLibrary")
        configuration.userContentController.addScriptMessageHandler(GeometryKernelHandler(resources:resources,linkedFiles:linkedModels20.files), contentWorld:.page, name:"geometryKernel")
        configuration.userContentController.addScriptMessageHandler(linkedModels20,contentWorld:.page,name:"linkedModel20")
        configuration.userContentController.addScriptMessageHandler(WorkflowModel20Handler(resources: resources), contentWorld: .page, name: "workflowModel20")
        web = WKWebView(frame: .zero, configuration: configuration)
        web.allowsMagnification = true
        let initialZoom = extensionPreferences.double(forKey: "traca.uiZoom")
        if initialZoom >= 0.75 && initialZoom <= 2.0 {
            web.pageZoom = CGFloat(initialZoom)
        }
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1192, height: 786),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        EditorApp.documents[ObjectIdentifier(window)] = self
        EditorApp.lastDocument = self
        window.minSize = NSSize(width: 720, height: 490)
        window.title = "Traca CAD"
        window.titleVisibility = .hidden
        let documentAccessory = NSTitlebarAccessoryViewController()
        documentAccessory.layoutAttribute = .left
        documentTitle.isBordered = false
        documentTitle.font = .systemFont(ofSize:13, weight:.semibold)
        documentTitle.addItem(withTitle:"Sense títol")
        let saveAs = NSMenuItem(title:"Desa com a…",action:#selector(documentSaveAs(_:)),keyEquivalent:"")
        saveAs.target = self
        documentTitle.menu?.addItem(saveAs)
        fitDocumentTitle()
        documentAccessory.view = documentTitle
        window.addTitlebarAccessoryViewController(documentAccessory)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.contentView = web
        window.center()
        makeMenu()
        if showWindow {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        web.loadFileURL(resources.appendingPathComponent("index.html"), allowingReadAccessTo: resources)
    }

    private func fitDocumentTitle() {
        documentTitle.sizeToFit()
        let label = documentTitle.title as NSString
        let font = documentTitle.font ?? NSFont.systemFont(ofSize:13)
        let width = ceil(label.size(withAttributes:[.font:font]).width) + 24
        documentTitle.setFrameSize(NSSize(width:min(360,width), height:documentTitle.frame.height))
    }
    @objc func documentSaveAs(_ sender:Any?) { if ready { call("command",["SaveAs"]) } }
    func makeMenu() {
        sunMenuItems.removeAll()
        let root = NSMenu()
        func append(_ label:String, _ menu:NSMenu) {
            let parent = NSMenuItem(title:label, action:nil, keyEquivalent:"")
            menu.title = label
            parent.submenu = menu
            root.addItem(parent)
        }
        let application = NSMenu(title:"Traca CAD")
        application.autoenablesItems = false
        Usage.shared?.addItem(to: application)
        application.addItem(withTitle:"Quant a Traca CAD", action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent:"")
        let updates = application.addItem(withTitle:"Cerca actualitzacions…", action:nil, keyEquivalent:"")
        updates.isEnabled = false
        updates.toolTip = "Traca CAD s’actualitza des de la seva instal·lació local."
        application.addItem(.separator())
        let settings = application.addItem(withTitle:"Preferències…", action:#selector(runMenu(_:)), keyEquivalent:",")
        settings.target = self
        settings.representedObject = ["command":"ModelOptions"]
        let shortcuts = application.addItem(withTitle:"Dreceres i accessibilitat…", action:#selector(runMenu(_:)), keyEquivalent:"/")
        shortcuts.target = self
        shortcuts.representedObject = ["command":"KeyboardShortcuts"]
        application.addItem(.separator())
        let services = NSMenu(title:"Serveis")
        application.addItem(withTitle:"Serveis", action:nil, keyEquivalent:"").submenu = services
        NSApp.servicesMenu = services
        application.addItem(.separator())
        application.addItem(withTitle:"Amaga Traca CAD", action:#selector(NSApplication.hide(_:)), keyEquivalent:"h")
        let hideOthers = application.addItem(withTitle:"Amaga les altres apps", action:#selector(NSApplication.hideOtherApplications(_:)), keyEquivalent:"h")
        hideOthers.keyEquivalentModifierMask = [.command,.option]
        application.addItem(withTitle:"Mostra-ho tot", action:#selector(NSApplication.unhideAllApplications(_:)), keyEquivalent:"")
        application.addItem(.separator())
        application.addItem(withTitle:"Surt de Traca CAD", action:#selector(NSApplication.terminate(_:)), keyEquivalent:"q")
        append("Traca CAD", application)
        func populate(_ layout:[[String:Any]], _ menu:NSMenu) {
            menu.autoenablesItems = layout.contains { ($0["native"] as? String)?.hasPrefix("appkit:") == true }
            for entry in layout {
                guard let title = entry["title"] as? String else { menu.addItem(.separator()); continue }
                let key = entry["key"] as? String ?? ""
                let leaf = NSMenuItem(title:title, action:nil, keyEquivalent:key)
                if !key.isEmpty {
                    let bits = entry["mod"] as? Int ?? 0
                    var mask:NSEvent.ModifierFlags = bits & 8 == 0 ? [.command] : []
                    if bits & 1 != 0 { mask.insert(.shift) }
                    if bits & 2 != 0 { mask.insert(.option) }
                    if bits & 4 != 0 { mask.insert(.control) }
                    leaf.keyEquivalentModifierMask = mask
                }
                if entry["native"] as? String == "systemShare" {
                    menu.addItem(makeShareItem20(title))
                    continue
                } else if let nodes = entry["children"] as? [[String:Any]] {
                    let submenu = NSMenu(title:title)
                    populate(nodes, submenu)
                    leaf.submenu = submenu
                } else if let native = entry["native"] as? String, native == "recents" {
                    let recent = NSMenu(title:title)
                    recent.delegate = self
                    leaf.submenu = recent
                } else if let native = entry["native"] as? String, native.hasPrefix("appkit:") {
                    leaf.action = NSSelectorFromString(String(native.dropFirst("appkit:".count)))
                } else if let native = entry["native"] as? String {
                    leaf.representedObject = native
                    leaf.target = self
                    leaf.action = #selector(runNativeItem(_:))
                } else if entry["command"] != nil || entry["script"] != nil {
                    leaf.representedObject = entry
                    if let script=entry["script"] as? String, script.lowercased().replacingOccurrences(of:"_",with:"").hasPrefix("-sun showpanel") {sunMenuItems.append(leaf)}
                    if entry["command"] as? String == "ToggleSafeFrame" {safeFrameMenuItem=leaf}
                    if entry["script"] as? String == "_-WebBrowser _Visible _Toggle _Enter" {browserToggleMenuItem=leaf}
                    leaf.target = self
                    leaf.action = #selector(runMenu(_:))
                } else {
                    leaf.isEnabled = false
                    leaf.toolTip = "Aquesta ordre encara és pendent a Traca CAD."
                }
                menu.addItem(leaf)
            }
        }
        if let data = try? Data(contentsOf:resources.appendingPathComponent("menu-mac.json")),
           let menus = (try? JSONSerialization.jsonObject(with:data)) as? [[String:Any]] {
            for entry in menus {
                guard let label = entry["title"] as? String, let rows = entry["children"] as? [[String:Any]] else { continue }
                let menu = NSMenu(title:label)
                populate(rows, menu)
                append(label, menu)
                if label == "Finestra" { windowList = menu; menu.delegate = self }
                if label == "Ajuda" { NSApp.helpMenu = menu }
            }
        }
        documentMenu = root
        NSApp.mainMenu = root
        updateWindowList()
    }
    func windowDidBecomeKey(_ notification:Notification) {
        Usage.shared?.report()
        EditorApp.lastDocument = self
        if let menu=documentMenu, NSApp.mainMenu !== menu {
            NSApp.mainMenu=menu; NSApp.helpMenu=menu.item(withTitle:"Ajuda")?.submenu
        }
        updateWindowList()
    }
    func windowWillClose(_ notification:Notification) {
        clearWorkflowRecovery20()
        for viewport in Array(viewportWindows) { viewport.window.close() }
        batchID=nil;renderer.cancel();viewportRenderer.cancel()
        web.configuration.userContentController.removeScriptMessageHandler(forName:"documentAction")
        EditorApp.documents.removeValue(forKey:ObjectIdentifier(window))
        if EditorApp.lastDocument === self {EditorApp.lastDocument=nil}
        for document in EditorApp.documents.values { document.updateWindowList() }
    }
    @discardableResult func newWindow(_ onReady:((EditorApp)->Void)?=nil)->EditorApp {
        let next=EditorApp(resources:resources,extensionPreferences:extensionPreferences,websiteDataStore:websiteDataStore,modelPasteboard:modelPasteboard,showWindow:showWindow)
        next.didBecomeReady={ [weak next] in guard let next else {return}; next.didBecomeReady=nil; onReady?(next) }
        next.buildWindow()
        next.window.cascadeTopLeft(from:NSPoint(x:window.frame.minX+22,y:window.frame.maxY-22))
        return next
    }
    func showFile(_ url:URL) {
        guard url.pathExtension.lowercased()=="3dm" else {startOpen(url);return}
        if let existing=EditorApp.documents.values.first(where:{$0.currentFile?.standardizedFileURL==url.standardizedFileURL}) {
            existing.window.makeKeyAndOrderFront(nil);return
        }
        if dirty || currentFile != nil {newWindow{$0.startOpen(url)}} else {startOpen(url)}
    }
    func duplicateDocument() {
        guard ready,!fileBusy else {return}
        let name=(currentFile?.deletingPathExtension().lastPathComponent ?? window.title)+" (còpia).3dm"
        web.callAsyncJavaScript("return await traca.copyDocumentBytes()",arguments:[:],in:nil,in:.page) { [weak self] result in
            switch result {
            case .success(let value):
                if let data=value as? String {self?.newWindow{$0.call("openIndependentCopy",[data,name])}}
            case .failure(let error): self?.showError(error.localizedDescription)
            }
        }
    }
    func templateDocument(){
        guard !fileBusy else {return}
        let panel=NSOpenPanel();panel.allowedContentTypes=[UTType(filenameExtension:"3dm") ?? .data]
        panel.prompt="Crea el model";panel.message="Tria la plantilla 3DM."
        panel.beginSheetModal(for:window){[weak self] response in
            guard let self,response == .OK,let url=panel.url else{return}
            do {
                let bytes=try Data(contentsOf:url)
                self.newWindow{$0.call("openIndependentCopy",[bytes.base64EncodedString(),"Sense títol.3dm"])}
            }catch{self.showError(error.localizedDescription)}
        }
    }
    func relocateDocument(rename:Bool){
        guard !fileBusy else{return}
        guard let source=currentFile else {call("command",["SaveAs"]);return}
        let save={ [weak self] (target:URL) in
            guard let self, self.currentFile==source,target.standardizedFileURL != source.standardizedFileURL else{return}
            do {
                var coordination:NSError?,issue:Error?
                NSFileCoordinator().coordinate(writingItemAt:source,options:.forMoving,writingItemAt:target,options:[],error:&coordination){old,new in
                    do{try FileManager.default.moveItem(at:old,to:new)}catch{issue=error}
                }
                if let error:Error=coordination ?? issue {throw error}
                self.currentFile=target;self.window.representedURL=target
                NSDocumentController.shared.noteNewRecentDocumentURL(target);self.call("documentRenamed",[target.lastPathComponent])
            }catch{self.showError(error.localizedDescription)}
        }
        if rename {
            let alert=NSAlert();alert.messageText="Canvia el nom del document"
            let name=NSTextField(string:source.deletingPathExtension().lastPathComponent);name.frame.size=NSSize(width:275,height:24)
            alert.accessoryView=name;alert.addButton(withTitle:"Canvia el nom");alert.addButton(withTitle:"Cancel·la")
            alert.window.initialFirstResponder=name
            alert.beginSheetModal(for:window){response in
                guard response == .alertFirstButtonReturn else{return}
                let n=name.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
                guard !n.isEmpty,n != ".",n != "..",!n.contains("/"),!n.contains(":") else {self.showError("El nom de fitxer no és vàlid.");return}
                save(source.deletingLastPathComponent().appendingPathComponent(n.lowercased().hasSuffix(".3dm") ? n : n+".3dm"))
            }
        }else{
            let panel=NSOpenPanel();panel.canChooseDirectories=true;panel.canChooseFiles=false;panel.canCreateDirectories=true
            panel.prompt="Trasllada";panel.directoryURL=source.deletingLastPathComponent()
            panel.beginSheetModal(for:window){r in if r == .OK,let directory=panel.url{save(directory.appendingPathComponent(source.lastPathComponent))}}
        }
    }
    func closeAllDocuments(){
        let docs=Array(EditorApp.documents.values)
        for d in docs where !d.confirmReplace(){return}
        for d in docs{d.closing=true;d.window.close()}
    }
    func menuNeedsUpdate(_ menu:NSMenu) {
        if menu === windowList { updateWindowList(); return }
        menu.removeAllItems()
        let recent = NSDocumentController.shared
        for url in recent.recentDocumentURLs {
            let entry = menu.addItem(withTitle:url.lastPathComponent, action:#selector(openRecent(_:)), keyEquivalent:"")
            entry.target = self
            entry.representedObject = url
        }
        if !menu.items.isEmpty { menu.addItem(.separator()) }
        let clear = menu.addItem(withTitle:"Vaciar menú", action:#selector(NSDocumentController.clearRecentDocuments(_:)), keyEquivalent:"")
        clear.target = recent
    }
    private func updateWindowList() {
        guard let menu=windowList else { return }
        if let fullScreen=menu.items.first(where:{($0.representedObject as? String) == "fullScreen"}) {
            fullScreen.title=window.styleMask.contains(.fullScreen) ? "Salir de pantalla completa" : "Usar pantalla completa"
        }
        for item in menu.items where item.action == #selector(showWindowFromMenu(_:)) { menu.removeItem(item) }
        let windows=EditorApp.documents.values.compactMap { $0.window }.sorted {
            let order=$0.title.localizedStandardCompare($1.title)
            return order == .orderedSame ? $0.windowNumber < $1.windowNumber : order == .orderedAscending
        }
        for other in windows {
            let item=menu.addItem(withTitle:other.title, action:#selector(showWindowFromMenu(_:)), keyEquivalent:"")
            item.target=self
            item.tag=other.windowNumber
            item.toolTip=other.representedURL?.path
            item.state=other.isKeyWindow ? .on : .off
        }
    }
    @objc func showWindowFromMenu(_ sender:NSMenuItem) {
        guard let other=NSApp.window(withWindowNumber:sender.tag) else { return }
        if let target=EditorApp.documents[ObjectIdentifier(other)] {EditorApp.lastDocument=target}
        if other.isMiniaturized { other.deminiaturize(sender) }
        other.makeKeyAndOrderFront(sender)
    }
    func windowDidEnterFullScreen(_ notification:Notification) { updateWindowList() }
    func windowDidExitFullScreen(_ notification:Notification) { updateWindowList() }
    @objc func openRecent(_ sender:NSMenuItem) {
        if let url = sender.representedObject as? URL { showFile(url) }
    }
    @objc func runNativeItem(_ sender:NSMenuItem) {
        let links=["learn":"https://www.rhino3d.com/learn/", "samples":"https://www.rhino3d.com/tutorials/",
                   "manual":"https://docs.mcneel.com/rhino/9/help/es-es/index.htm", "developer":"https://developer.rhino3d.com/guides/",
                   "support":"https://www.rhino3d.com/support/", "plugins":"https://www.food4rhino.com/"]
        if let id=sender.representedObject as? String,id.hasPrefix("reference:"),
           let address=links[String(id.dropFirst(10))],let url=URL(string:address){NSWorkspace.shared.open(url);return}
        switch sender.representedObject as? String {
        case "closeAll": closeAllDocuments()
        case "duplicate": duplicateDocument()
        case "rename","move": relocateDocument(rename:sender.representedObject as? String=="rename")
        case "template": templateDocument()
        case "close": window.performClose(sender)
        case "minimize": window.performMiniaturize(sender)
        case "zoom": window.performZoom(sender)
        case "fullScreen": window.toggleFullScreen(sender)
        case "center": window.center()
        case "front": NSApp.arrangeInFront(sender)
        case "about": NSApp.orderFrontStandardAboutPanel(sender)
        default: break
        }
    }
    func showBrowserPanel(toggle: Bool) {
        if let item=browserItem {
            item.isCollapsed=toggle ? !item.isCollapsed : false
            if !item.isCollapsed {browserPanel?.showPage()}
            return
        }
        let panel=WebPanel(preferences:extensionPreferences)
        let split=NSSplitViewController()
        let editor=NSViewController()
        web.removeFromSuperview()
        editor.view=web
        split.splitView.isVertical=true
        let editorItem=NSSplitViewItem(viewController:editor)
        editorItem.minimumThickness=320
        let item=NSSplitViewItem(viewController:panel)
        item.minimumThickness=245;item.maximumThickness=650
        item.preferredThicknessFraction=0.3;item.canCollapse=true
        split.addSplitViewItem(editorItem);split.addSplitViewItem(item)
        browserPanel=panel;browserItem=item
        browserVisibility=item.observe(\.isCollapsed,options:[.initial,.new]) { [weak self] pane,_ in
            self?.browserToggleMenuItem?.state=pane.isCollapsed ? .off : .on
        }
        panel.closePanel={ [weak item] in item?.isCollapsed=true }
        window.contentViewController=split
        panel.showPage()
    }
    @objc func runMenu(_ sender: NSMenuItem) {
        guard ready, let binding = sender.representedObject as? [String:Any] else { return }
        if let command = binding["command"] as? String {
            if binding["modelShortcut"] as? Bool == true && NSApp.currentEvent?.type == .keyDown {
                call("macModelShortcut",[command])
            } else {
                call(binding["panelToggle"] as? Bool == true ? "macMenuToggle20":"macMenuCommand",[command])
            }
        }
        else if let script = binding["script"] as? String { call("macMenuScript",[script]) }
    }
    func call(_ name: String, _ args: [Any] = [], completion: ((Any?, Error?) -> Void)? = nil) {
        do {
            let data = try JSONSerialization.data(withJSONObject: args)
            guard let literal = String(data: data, encoding: .utf8) else { return }
            web.evaluateJavaScript("window.traca.\(name)(...\(literal))", completionHandler: completion)
        } catch { completion?(nil, error) }
    }
    func confirmReplace() -> Bool {
        guard dirty else { return true }
        let alert = NSAlert()
        alert.messageText = "Vols descartar els canvis del model?"
        alert.informativeText = "Pots continuar editant i desar el document amb ⌘S."
        alert.addButton(withTitle: "Continua editant")
        alert.addButton(withTitle: "Descarta els canvis")
        return alert.runModal() == .alertSecondButtonReturn
    }
    func showError(_ message: String) {
        if ready { call("reportError", [message]) }
        else { loadFailed?(message); NSLog("Traca CAD: %@", message) }
    }
    func startOpen(_ url: URL) {
        guard ready, !fileBusy else { pendingFiles.append(url); return }
        if url.pathExtension.lowercased() == "rws" { openWorksession(url); return }
        if url.pathExtension.lowercased() != "3dm" {
            startImport(url)
            return
        }
        guard confirmReplace() else { openNextFile(); return }
        fileBusy = true
        openModelFile(url) { _ in self.fileBusy = false }
    }
    private func openModelFile(_ url: URL, fromWorksession: Bool = false, complete: @escaping (Bool) -> Void) {
        do {
            let data = try Data(contentsOf: url, options: .mappedIfSafe)
            let modified = (try? url.resourceValues(forKeys:[.contentModificationDateKey]))?.contentModificationDate
            let rootToken=linkedModels20.files.open(url)
            openingModelToken = rootToken
            web.callAsyncJavaScript("return await window.traca.openNativeFile(bytes,name,modified,rootToken,preserveWorksession)",
                                    arguments:["bytes":data.base64EncodedString(),"name":url.lastPathComponent,"rootToken":rootToken,
                                               "modified":(modified?.timeIntervalSince1970 ?? 0)*1000,"preserveWorksession":fromWorksession],
                                    in:nil,in:.page) { [weak self] result in
                guard let self else { return }
                self.openingModelToken = nil
                switch result {
                case .success(let value):
                    if fromWorksession {
                        self.worksessionTokens.removeValue(forKey: rootToken)
                        self.worksessionIndices.removeValue(forKey: rootToken)
                    } else {
                        self.resetWorksession(keeping: rootToken)
                    }
                    if value as? String == "document" { self.clearWorkflowRecovery20() }
                    if let previous=self.linkedToken20, previous != rootToken {self.linkedModels20.files.release(previous)}
                    self.linkedAnchor20=url.standardizedFileURL;self.linkedToken20=rootToken
                    self.currentFile = (value as? String == "document") ? url : nil
                    self.window.representedURL = self.currentFile
                    if let document=self.currentFile { NSDocumentController.shared.noteNewRecentDocumentURL(document) }
                    complete(true)
                case .failure(let error):
                    if self.linkedToken20 != rootToken && !fromWorksession {self.linkedModels20.files.release(rootToken)}
                    let detail = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String
                    self.showError(detail ?? error.localizedDescription)
                    complete(false)
                }
            }
        } catch { showError(error.localizedDescription); complete(false) }
    }
    func startImport(_ url: URL) {
        fileBusy = true
        do {
            let kind = url.pathExtension.lowercased()
            var source = url
            if ["rhp","gha"].contains(kind), (try url.resourceValues(forKeys:[.isDirectoryKey])).isDirectory == true {
                guard let executable = Bundle(url:url)?.executableURL,
                      executable.resolvingSymlinksInPath().path.hasPrefix(url.resolvingSymlinksInPath().path + "/") else {
                    throw CocoaError(.fileReadUnsupportedScheme)
                }
                source = executable
            }
            let data = try Data(contentsOf:source, options:.mappedIfSafe)
            if ["rhp","gha","zip"].contains(kind), data.count>64*1024*1024 {
                throw NSError(domain:"Traça",code:2,userInfo:[NSLocalizedDescriptionKey:"El connector supera el límit de lectura de 64 MiB."])
            }
            web.callAsyncJavaScript("return await window.traca.openAux(bytes,name)",
                                    arguments: ["bytes":data.base64EncodedString(), "name":url.lastPathComponent],
                                    in: nil, in: .page) { [weak self] result in
                self?.fileBusy = false
                if case let .failure(error) = result { self?.showError(error.localizedDescription) }
            }
        } catch { fileBusy = false; showError(error.localizedDescription) }
    }
    func openPanel(_ kind: String = "all") {
        guard !fileBusy else { return }
        let graph = ["gh","ghx","ghz","tgraph"]
        let packages = ["ghuser","yak","rhi","rui","tracaext","json","txt","gha","rhp","zip"]
        let mesh = ["stl","obj"]
        let exts = ["graph":graph,"plugins":packages,"mesh":mesh,"worksession":["rws"],
                    "all":["3dm","rws"]+graph+packages+mesh][kind] ?? ["3dm","rws"]
        let p = NSOpenPanel()
        applyWorkflowFolder20(p)
        p.allowedContentTypes = exts.compactMap { UTType(filenameExtension: $0) }
        p.canChooseDirectories = false
        p.allowsMultipleSelection = false
        fileBusy = true
        p.beginSheetModal(for: window) { [weak self] response in
            self?.fileBusy = false
            if response == .OK, let url = p.url { self?.showFile(url) }
        }
    }
    private func chooseAlerterSound() {
        guard !fileBusy else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.audio]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        fileBusy = true
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self else { return }
            self.fileBusy = false
            guard response == .OK, let url = panel.url else { return }
            guard NSSound(contentsOf: url, byReference: true) != nil else {
                self.call("notify", ["Alerter · El fitxer d’àudio no es pot llegir."])
                return
            }
            do {
                let bookmark = try url.bookmarkData(options: [.minimalBookmark])
                self.extensionPreferences.set(bookmark, forKey: self.alerterSoundKey)
                self.call("alerterSoundSelected", [url.lastPathComponent])
            } catch {
                self.call("notify", ["Alerter · No s’ha pogut desar el fitxer d’àudio."])
            }
        }
    }
    func attachWorksessionFiles() {
        guard !fileBusy else { return }
        let panel=NSOpenPanel()
        panel.allowedContentTypes=[UTType(filenameExtension:"3dm") ?? .data]
        panel.allowsMultipleSelection=true
        panel.canChooseDirectories=false
        fileBusy=true
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self else { return }
            self.fileBusy=false
            if response == .OK { self.addWorksessionFiles(panel.urls) }
        }
    }
    func addWorksessionFiles(_ urls: [URL]) {
        let files = urls.compactMap { registerWorksessionModel($0) }
        if !files.isEmpty { call("worksessionFiles",[files]) }
    }
    private func registerWorksessionModel(_ selected: URL, model: WorksessionArchive.Model? = nil, index: Int? = nil) -> [String: Any]? {
        let url = selected.standardizedFileURL.resolvingSymlinksInPath()
        guard url != (currentFile ?? linkedAnchor20)?.standardizedFileURL.resolvingSymlinksInPath() else { return nil }
        let token = linkedModels20.files.open(url)
        guard worksessionTokens[token] == nil else { return nil }
        worksessionTokens[token] = url
        worksessionIndices[token] = index
        var file: [String: Any] = ["token": token, "name": url.lastPathComponent, "path": url.path,
                                  "visible": model?.visible ?? true, "layers": model?.layers.map(\.bridge) ?? []]
        file["locked"] = model?.locked
        file["color"] = model?.color
        return file
    }
    private func releaseWorksessionModel(_ token: String) {
        worksessionIndices.removeValue(forKey: token)
        if worksessionTokens.removeValue(forKey: token) != nil, token != linkedToken20, token != openingModelToken {
            linkedModels20.files.release(token)
        }
    }
    private func resetWorksession(keeping token: String? = nil) {
        for key in Array(worksessionTokens.keys) where key != token { releaseWorksessionModel(key) }
        if let token {
            worksessionTokens.removeValue(forKey: token)
            worksessionIndices.removeValue(forKey: token)
        }
        worksessionPath = nil
        worksessionBaseline = nil
        worksessionActiveIndex = nil
        unresolvedWorksessionModels.removeAll()
    }
    enum WorksessionModelChange { case save, discard, cancel }

    func confirmWorksessionModelChange() -> WorksessionModelChange {
        let alert = NSAlert()
        alert.messageText = "Vols desar el model actiu abans de continuar?"
        alert.informativeText = "El model es tancarà quan s’obri l’altre fitxer."
        alert.addButton(withTitle: "Desa")
        alert.addButton(withTitle: "Cancel·la")
        alert.addButton(withTitle: "Descarta els canvis")
        switch alert.runModal() {
        case .alertFirstButtonReturn: return .save
        case .alertThirdButtonReturn: return .discard
        default: return .cancel
        }
    }

    private func withWorksessionModelChange(_ proceed: @escaping () -> Void) {
        guard dirty else { proceed(); return }
        switch confirmWorksessionModelChange() {
        case .cancel: fileBusy = false
        case .discard: proceed()
        case .save:
            if let currentFile { saveBeforeWorksessionChange(to: currentFile, proceed: proceed); return }
            chooseExportURL(name: window.title + ".3dm", suffix: "3dm") { [weak self] url in
                guard let self else { return }
                guard let url else { self.fileBusy = false; return }
                let canonical = url.standardizedFileURL.resolvingSymlinksInPath()
                guard canonical.pathExtension.lowercased() == "3dm",
                      !self.worksessionTokens.values.contains(canonical),
                      !self.isEditingWorksessionModelElsewhere(canonical) else {
                    self.fileBusy = false
                    self.showError("Tria un fitxer 3DM que no estigui obert ni adjunt a la sessió.")
                    return
                }
                self.saveBeforeWorksessionChange(to: url, proceed: proceed)
            }
        }
    }

    private func isEditingWorksessionModelElsewhere(_ url: URL) -> Bool {
        EditorApp.documents.values.contains {
            $0 !== self && $0.currentFile?.standardizedFileURL.resolvingSymlinksInPath() == url
        }
    }

    private func saveBeforeWorksessionChange(to url: URL, proceed: @escaping () -> Void) {
        web.callAsyncJavaScript("return await window.traca.worksessionActiveBytes()", arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            do {
                guard let record = try result.get() as? [String: Any], let encoded = record["bytes"] as? String,
                      let data = Data(base64Encoded: encoded), let revision = record["revision"] as? Int else {
                    throw CocoaError(.fileWriteUnknown)
                }
                try self.writeModel(data, to: url, revision: revision) { clean in
                    if clean { proceed() }
                    else {
                        self.fileBusy = false
                        self.showError("El model ha canviat mentre es desava. Torna a provar el canvi de model.")
                    }
                }
            } catch {
                self.fileBusy = false
                self.showError(error.localizedDescription)
            }
        }
    }

    private func activateWorksessionModel(_ token: String) {
        guard !fileBusy, let target = worksessionTokens[token] else { return }
        guard !isEditingWorksessionModelElsewhere(target) else {
            showError("Aquest model ja està obert per editar en una altra finestra de Traca CAD.")
            return
        }
        fileBusy = true
        withWorksessionModelChange { [weak self] in
            guard let self else { return }
            let former = self.currentFile
            let formerIndex = self.worksessionActiveIndex
            let nextIndex = self.worksessionIndices[token]
            self.openModelFile(target, fromWorksession: true) { [weak self] opened in
                guard let self else { return }
                guard opened else { self.fileBusy = false; return }
                self.worksessionActiveIndex = nextIndex
                let files = former.flatMap { self.registerWorksessionModel($0, index: formerIndex) }.map { [$0] } ?? []
                self.web.callAsyncJavaScript("return await window.traca.worksessionFormerActive(files)",
                    arguments: ["files": files], in: nil, in: .page) { [weak self] result in
                    guard let self else { return }
                    self.fileBusy = false
                    if case .failure(let error) = result { self.showError(error.localizedDescription) }
                }
            }
        }
    }

    private func openWorksession(_ url: URL) {
        guard #available(macOS 14, *) else { showError("Els fitxers RWS requereixen macOS 14 o posterior."); return }
        fileBusy = true
        let codec = worksessionCodec
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let result = Result { try codec.read(url) }
            DispatchQueue.main.async {
                guard let self else { return }
                switch result {
                case .failure(let error):
                    self.showError(error.localizedDescription)
                    self.fileBusy = false
                case .success(let (archive, baseline)):
                    let model = archive.models[archive.active]
                    guard let active = model.resolve(beside: url) else {
                        self.showError("No s’ha trobat el 3DM actiu de la sessió: " + (model.relative.isEmpty ? model.full : model.relative))
                        self.fileBusy = false
                        return
                    }
                    guard !self.isEditingWorksessionModelElsewhere(active) else {
                        self.showError("El model actiu ja està obert per editar en una altra finestra de Traca CAD.")
                        self.fileBusy = false
                        return
                    }
                    self.withWorksessionModelChange {
                        self.openModelFile(active) { opened in
                            guard opened else { self.fileBusy = false; return }
                            self.restoreWorksession(archive, baseline: baseline, at: url)
                        }
                    }
                }
            }
        }
    }
    private func restoreWorksession(_ archive: WorksessionArchive, baseline: Data, at url: URL) {
        worksessionPath = url
        worksessionBaseline = baseline
        worksessionActiveIndex = archive.active
        var files: [[String: Any]] = []
        for (index, model) in archive.models.enumerated() where index != archive.active {
            if let source = model.resolve(beside: url) {
                if let file = registerWorksessionModel(source, model: model, index: index) { files.append(file) }
            } else {
                unresolvedWorksessionModels.append(.init(full: model.full, relative: model.relative, index: index, visible: model.visible))
            }
        }
        let missing = unresolvedWorksessionModels.map { $0.relative.isEmpty ? $0.full : $0.relative }
        web.callAsyncJavaScript("return await window.traca.worksessionFiles(files, missing)", arguments: ["files": files, "missing": missing],
                                in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            self.fileBusy = false
            if case .failure(let error) = result { self.showError(error.localizedDescription) }
        }
    }
    private func saveWorksession(_ body: [String: Any]) {
        guard !fileBusy else { return }
        guard #available(macOS 14, *) else { showError("Els fitxers RWS requereixen macOS 14 o posterior."); return }
        guard let active = currentFile?.standardizedFileURL.resolvingSymlinksInPath() else {
            showError("Desa el model actiu com a fitxer 3DM abans de desar la sessió.")
            return
        }
        guard let entries = body["entries"] as? [[String: Any]], entries.count <= 128,
              let json = try? JSONSerialization.data(withJSONObject: entries),
              let edits = try? JSONDecoder().decode([WorksessionFileCodec.ReferenceEdit].self, from: json) else {
            showError("No s’han pogut llegir els models adjunts de la sessió.")
            return
        }
        fileBusy = true
        let name = (worksessionPath ?? active).deletingPathExtension().lastPathComponent + ".rws"
        chooseExportURL(name: name, suffix: "rws") { [weak self] url in
            guard let self else { return }
            guard let url else { self.fileBusy = false; return }
            guard url.pathExtension.lowercased() == "rws" else {
                self.fileBusy = false
                self.showError("Tria un nom de sessió amb l’extensió .rws.")
                return
            }
            self.writeWorksession(edits, active: active, to: url)
        }
    }
    private func writeWorksession(_ edits: [WorksessionFileCodec.ReferenceEdit], active: URL, to url: URL) {
        var records = [WorksessionFileCodec.ModelRecord(active, beside: url, index: worksessionActiveIndex)]
        var indices: [String: Int] = [:]
        for edit in edits {
            guard let link = worksessionTokens[edit.token], link != active, indices[edit.token] == nil else { continue }
            indices[edit.token] = records.count
            records.append(.init(link, beside: url, index: worksessionIndices[edit.token], visible: edit.visible,
                                 locked: edit.locked, color: edit.color, layers: edit.layers))
        }
        var nextUnresolved: [WorksessionFileCodec.ModelRecord] = []
        for model in unresolvedWorksessionModels {
            let previousFolder = worksessionPath?.deletingLastPathComponent()
            let relative = model.relative.replacingOccurrences(of: "\\", with: "/")
            var stored = model
            if let previousFolder, !relative.isEmpty, !relative.hasPrefix("/"), !relative.contains(":") {
                let expected = previousFolder.appendingPathComponent(relative).standardizedFileURL
                let rebased = WorksessionFileCodec.ModelRecord(expected, beside: url, visible: model.visible)
                stored = .init(full: model.full.isEmpty ? rebased.full : model.full, relative: rebased.relative,
                               index: model.index, visible: model.visible)
            }
            records.append(stored)
            nextUnresolved.append(.init(full: stored.full, relative: stored.relative, index: records.count - 1, visible: stored.visible))
        }
        let codec = worksessionCodec, baseline = worksessionBaseline
        let snapshot = records, savedIndices = indices, savedUnresolved = nextUnresolved
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let result = Result { try codec.write(snapshot, baseline: baseline, to: url) }
            DispatchQueue.main.async {
                guard let self else { return }
                self.fileBusy = false
                switch result {
                case .success(let data):
                    self.worksessionPath = url
                    self.worksessionBaseline = data
                    self.worksessionActiveIndex = 0
                    self.worksessionIndices = savedIndices.filter { self.worksessionTokens[$0.key] != nil }
                    self.unresolvedWorksessionModels = savedUnresolved
                    self.call("notify", ["Sessió desada · " + url.lastPathComponent])
                case .failure(let error): self.showError(error.localizedDescription)
                }
            }
        }
    }
    private func playAlerterSound(_ kind: String) {
        if kind == "system" { NSSound.beep(); return }
        guard kind == "file" else { return }
        var stale = false
        guard let bookmark = extensionPreferences.data(forKey: alerterSoundKey),
              let url = try? URL(resolvingBookmarkData: bookmark, options: [.withoutUI, .withoutMounting], bookmarkDataIsStale: &stale),
              let sound = NSSound(contentsOf: url, byReference: true) else {
            call("notify", ["Alerter · Torna a triar el fitxer d’àudio."])
            return
        }
        if stale, let updated = try? url.bookmarkData(options: [.minimalBookmark]) {
            extensionPreferences.set(updated, forKey: alerterSoundKey)
        }
        alerterSound?.stop()
        alerterSound = sound
        if !sound.play() { call("notify", ["Alerter · El fitxer d’àudio no s’ha pogut reproduir."]) }
    }
    func exportFile(_ body:[String:Any]) {
        guard !fileBusy, let suffix = body["suffix"] as? String, ["obj","stl","dxf","step","tgraph","gh","ghx","ghz","png","3dm","txt","zip","rui","csv","rhsettings","pat"].contains(suffix),
              let payload = body["bytes"] as? String, let data = Data(base64Encoded:payload) else { return }
        let name = body["name"] as? String ?? "Model."+suffix
        fileBusy = true
        chooseExportURL(name:name, suffix:suffix) { [weak self] url in
            self?.fileBusy = false
            guard let url else { return }
            do { try data.write(to:url,options:.atomic) } catch { self?.showError(error.localizedDescription) }
        }
    }
    func chooseLayoutExportDirectory(completion:@escaping(URL?)->Void) {
        let panel=NSOpenPanel()
        applyWorkflowFolder20(panel)
        panel.canChooseDirectories=true
        panel.canChooseFiles=false
        panel.canCreateDirectories=true
        panel.prompt="Exporta"
        panel.message="Tria on vols crear la carpeta de plànols."
        panel.beginSheetModal(for:window){response in completion(response == .OK ? panel.url:nil)}
    }
    func exportLayoutFiles(_ body:[String:Any]) {
        func validName(_ name:String)->Bool {
            !name.isEmpty && name != "." && name != ".." && name.utf8.count<=255 &&
            name.rangeOfCharacter(from:CharacterSet.controlCharacters.union(CharacterSet(charactersIn:"/:"))) == nil
        }
        guard !fileBusy, let folder=body["folder"] as? String, validName(folder),
              let records=body["files"] as? [[String:String]], (2...128).contains(records.count)
        else {return}
        var files:[(String,Data)]=[], names=Set<String>(), size=0
        for item in records {
            guard let name=item["name"], validName(name), name.hasSuffix(".3dm"),
                  names.insert(name.precomposedStringWithCanonicalMapping.lowercased()).inserted,
                  let value=item["bytes"], value.utf8.count<=178956972,
                  let bytes=Data(base64Encoded:value), bytes.starts(with:Data("3D Geometry File Format ".utf8)),
                  bytes.count<=134217728-size
            else {showError("Els fitxers dels plànols no són vàlids.");return}
            size+=bytes.count
            files.append((name,bytes))
        }
        fileBusy=true
        chooseLayoutExportDirectory { [weak self] directory in
            guard let self else {return}
            defer {self.fileBusy=false}
            guard let directory else {return}
            let manager=FileManager.default
            let destination=directory.appendingPathComponent(folder,isDirectory:true)
            let stage=directory.appendingPathComponent(".traca-layout-"+UUID().uuidString,isDirectory:true)
            do {
                try manager.createDirectory(at:stage,withIntermediateDirectories:false)
                defer {try? manager.removeItem(at:stage)}
                for (name,bytes) in files {try bytes.write(to:stage.appendingPathComponent(name))}
                try manager.moveItem(at:stage,to:destination)
            } catch {self.showError(error.localizedDescription)}
        }
    }
    func chooseExportURL(name: String, suffix: String, completion: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        applyWorkflowFolder20(panel)
        let graphFormats = ["tgraph":"local.tracacad.tgraph", "gh":"com.mcneel.rhinoceros.gh", "ghx":"com.mcneel.rhinoceros.ghx","ghz":"local.tracacad.ghz"]
        panel.allowedContentTypes = [graphFormats[suffix].flatMap { UTType($0) } ?? UTType(filenameExtension:suffix) ?? .data]
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        panel.beginSheetModal(for:window) { reply in completion(reply == .OK ? panel.url : nil) }
    }
    func save(_ body: [String: Any]) {
        guard !fileBusy, let str = body["bytes"] as? String, let data = Data(base64Encoded: str), let revision = body["revision"] as? Int else { return }
        let promote = body["promote"] as? Bool == true
        if promote {
            guard body["saveAs"] as? Bool == true, data.count >= 32,
                  String(decoding: data[24..<32], as: UTF8.self).trimmingCharacters(in: .whitespaces) == "90" else {
                showError("La promoció requereix un fitxer 3DM v9 vàlid.")
                return
            }
        }
        func write(_ url: URL) {
            if promote {
                let target = url.standardizedFileURL.resolvingSymlinksInPath()
                if FileManager.default.fileExists(atPath: target.path) ||
                   target == currentFile?.standardizedFileURL.resolvingSymlinksInPath() || isEditingWorksessionModelElsewhere(target) {
                    showError("Tria un fitxer nou per conservar l’original v8.")
                    return
                }
            }
            do { try writeModel(data, to: url, revision: revision, promote: promote) }
            catch { showError(error.localizedDescription) }
        }
        if body["saveAs"] as? Bool != true, let url = currentFile { write(url); return }
        let p = NSSavePanel()
        applyWorkflowFolder20(p)
        p.allowedContentTypes = [UTType(filenameExtension: "3dm") ?? .data]
        p.nameFieldStringValue = body["name"] as? String ?? "Sense títol.3dm"
        p.canCreateDirectories = true
        fileBusy = true
        p.beginSheetModal(for: window) { [weak self] response in
            self?.fileBusy = false
            if response == .OK, let url = p.url { write(url) }
        }
    }
    private func writeModel(_ data: Data, to url: URL, revision: Int, promote: Bool = false, completion: ((Bool) -> Void)? = nil) throws {
        if promote {
            // Publish the completed archive only if the destination is still free.
            // Unlike replacing it atomically, linking also protects a file created after the panel.
            let stage = url.deletingLastPathComponent().appendingPathComponent(".traca-" + UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: stage) }
            try data.write(to: stage, options: .withoutOverwriting)
            try FileManager.default.linkItem(at: stage, to: url)
        } else {
            try data.write(to: url, options: .atomic)
        }
        currentFile = url
        window.representedURL = url
        NSDocumentController.shared.noteNewRecentDocumentURL(url)
        call("saved", [url.lastPathComponent, revision, promote]) { [weak self] result, _ in
            let clean = (result as? Bool) == true
            if clean { self?.clearWorkflowRecovery20() }
            completion?(clean)
        }
    }
    func printLayout(_ page: LayoutPrintView) {
        let info=NSPrintInfo.shared.copy() as! NSPrintInfo
        info.paperSize=page.frame.size
        info.topMargin=0;info.bottomMargin=0;info.leftMargin=0;info.rightMargin=0
        info.horizontalPagination = .clip; info.verticalPagination = .clip
        let operation=NSPrintOperation(view:page,printInfo:info)
        operation.runModal(for:window,delegate:nil,didRun:nil,contextInfo:nil)
    }
    func chooseRenderDirectory(completion:@escaping(URL?)->Void) {
        let panel=NSOpenPanel()
        panel.canChooseDirectories=true;panel.canChooseFiles=false;panel.canCreateDirectories=true
        panel.prompt="Renderitza";panel.message="Tria la carpeta per a les vistes renderitzades."
        panel.beginSheetModal(for:window){response in completion(response == .OK ? panel.url:nil)}
    }
    func renderBatch(_ body:[String:Any]) {
        guard let id=body["id"] as? String, UUID(uuidString:id) != nil,
              let json=body["scene"] as? String, let source=json.data(using:.utf8),
              let scene=(try? JSONSerialization.jsonObject(with:source)) as? [String:Any],
              let jobs=body["jobs"] as? [[String:Any]], !jobs.isEmpty else { return }
        func finish(_ state:String,_ message:String) {
            guard self.batchID==id else {return}
            self.batchID=nil
            self.call("renderEvent",[id,state,message])
        }
        let modelURL=currentFile
        batchID=id
        chooseRenderDirectory { [weak self] destination in
            guard let self,self.batchID==id else {return}
            guard let directory=destination else {finish("cancelled","");return}
            do {
                let names=try jobs.map { job -> String in
                    guard let name=job["name"] as? String,job["camera"] is [String:Any],
                          !name.isEmpty,name != ".",name != "..",!name.contains("/"),!name.contains(":")
                    else {throw NSError(domain:"Traça",code:1,userInfo:[NSLocalizedDescriptionKey:"Hi ha una vista amb un nom de fitxer invàlid."])}
                    return name+".png"
                }
                let unique=Set(names.map{$0.precomposedStringWithCanonicalMapping.lowercased()})
                guard unique.count==names.count else {finish("error","Dues vistes tenen el mateix nom de fitxer.");return}
                let files=names.map{directory.appendingPathComponent($0)}
                if let exists=files.first(where:{FileManager.default.fileExists(atPath:$0.path)}) {
                    finish("error","Ja existeix «"+exists.lastPathComponent+"». Tria una altra carpeta.");return
                }
                func next(_ index:Int) {
                    guard self.batchID==id else {return}
                    if index==jobs.count {finish("batchReady","S’han desat "+String(index)+" vistes a "+directory.lastPathComponent+".");return}
                    var frame=scene;frame["camera"]=jobs[index]["camera"]
                    if let sun=jobs[index]["sun"] as? [String:Any] {
                        guard sun["type"] as? String=="SUN", var lights=frame["lights"] as? [[String:Any]], lights.last?["type"] as? String=="SUN" else {
                            finish("error","Falta el sol del fotograma.");return
                        }
                        lights[lights.count-1]=sun;frame["lights"]=lights
                    }
                    do {
                        let text=String(decoding:try JSONSerialization.data(withJSONObject:frame),as:UTF8.self)
                        self.call("renderEvent",[id,"progress","Renderitzant "+names[index]+" ("+String(index+1)+"/"+String(jobs.count)+")…"])
                        self.renderer.start(id:id,json:text,modelURL:modelURL) { _,state,data in
                            guard self.batchID==id else {return}
                            guard state=="ready",let png=Data(base64Encoded:data) else {finish(state,data);return}
                            let temp=directory.appendingPathComponent(".traca-"+UUID().uuidString+".png")
                            do {
                                defer {try? FileManager.default.removeItem(at:temp)}
                                try png.write(to:temp,options:.withoutOverwriting)
                                try FileManager.default.linkItem(at:temp,to:files[index])
                                next(index+1)
                            } catch {finish("error",error.localizedDescription)}
                        }
                    } catch {finish("error",error.localizedDescription)}
                }
                next(0)
            } catch {finish("error",error.localizedDescription)}
        }
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              url.isFileURL, url.standardizedFileURL == resources.appendingPathComponent("index.html").standardizedFileURL,
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "ready":
            ready = true
            let finish = { [self] in
                openNextFile()
                didBecomeReady?()
                if showWindow { offerWorkflowRecovery20() }
            }
            if let packages = extensionPreferences.string(forKey: "traca.extensions.v1") {
                call("restoreExtensions", [packages]) { _, _ in finish() }
            } else { call("restoreExtensions", [NSNull()]) { _, _ in finish() } }
        case "workflowFile20": workflowFile20(body)
        case "openDocumentLink20":
            if let text=body["url"] as? String,let url=URL(string:text),let scheme=url.scheme?.lowercased(),
               ["https","http","mailto"].contains(scheme){NSWorkspace.shared.open(url)}
        case "appearance":
            switch body["theme"] as? String {
            case "dark": window.appearance = NSAppearance(named:.darkAqua)
            case "light": window.appearance = NSAppearance(named:.aqua)
            default: window.appearance = nil
            }
        case "uiZoom":
            if let scale = body["scale"] as? Double, scale >= 0.75, scale <= 2.0 {
                extensionPreferences.set(scale, forKey: "traca.uiZoom")
                for document in EditorApp.documents.values {
                    document.web.pageZoom = CGFloat(scale)
                }
            }
        case "webPanel":
            showBrowserPanel(toggle:body["toggle"] as? Bool ?? false)
        case "state":
            safeFrameMenuItem?.state = body["safeFrame"] as? Bool == true ? .on : .off
            for item in sunMenuItems {item.state = body["sunPanel"] as? Bool == true ? .on : .off}
            dirty = body["dirty"] as? Bool ?? false
            let filename = body["name"] as? String ?? "Sense títol.3dm"
            documentShareProvider20?.suggestedName=filename
            let title = currentFile == nil && filename == "Sense títol.3dm" ? "Sense títol" : filename
            if window.title != title {
                window.title = title
                for document in EditorApp.documents.values { document.updateWindowList() }
            }
            documentTitle.item(at:0)?.title = title
            documentTitle.title = title
            fitDocumentTitle()
            window.isDocumentEdited = dirty
        case "new":
            if !fileBusy { newWindow() }
        case "newGold":
            if !fileBusy { newWindow{$0.call("newGoldDocument")} }
        case "modelClipboard":
            if let text = body["text"] as? String, text.hasPrefix("Traça CAD 3DM 1\n"), text.utf8.count <= 64_000_000 {
                modelPasteboard.clearContents()
                modelPasteboard.setString(text, forType: NSPasteboard.PasteboardType("local.tracacad.clipboard.3dm"))
            }
        case "readModelClipboard":
            guard let token = body["token"] as? String, UUID(uuidString: token) != nil else { return }
            let value = modelPasteboard.string(forType: NSPasteboard.PasteboardType("local.tracacad.clipboard.3dm")) ?? ""
            let text = value.utf8.count <= 64_000_000 && value.hasPrefix("Traça CAD 3DM 1\n") ? value : ""
            if let data = try? JSONSerialization.data(withJSONObject: [token, text]),
               let literal = String(data: data, encoding: .utf8) {
                web.evaluateJavaScript("globalThis.tracaModelClipboardText?.(...\(literal))")
            }
        case "printLayout":
            if let text=body["svg"] as? String, let w=body["width"] as? Double, let h=body["height"] as? Double,
               let page=LayoutPrintView(svg:text, width:w, height:h) { printLayout(page) }
        case "imageClipboard":
            if let text=body["bytes"] as? String, let data=Data(base64Encoded:text), let img=NSImage(data:data) {
                let pb=NSPasteboard.general; pb.clearContents(); pb.writeObjects([img])
                call("notify",["Vista copiada al porta-retalls."])
            }
        case "ruiFinder":
            if let currentFile {NSWorkspace.shared.activateFileViewerSelecting([currentFile])}
            else if let directory=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first {NSWorkspace.shared.open(directory)}
        case "ruiHelp":
            if body["topic"] as? String=="grasshopper",let url=URL(string:"https://www.rhino3d.com/docs/grasshopper"){NSWorkspace.shared.open(url)}
        case "goldLink":
            let links = ["goldForum":"https://discourse.mcneel.com/t/grasshopper-gold/111522",
                         "goldVideos":"https://www.youtube.com/channel/UCXfynrbYIkFlrtoVCYJAwhA/videos?view_as=subscriber",
                         "goldCommunity":"https://t.me/joinchat/AAAAAFVKLoQFUo7JLr0QQg",
                         "goldShop":"https://www.cgtrader.com/3d-print-models/jewelry/other/grasshopper-gold"]
            if let key = body["key"] as? String, let link = links[key], let url = URL(string:link) { NSWorkspace.shared.open(url) }
        case "open": openPanel()
        case "pick": openPanel(body["kind"] as? String ?? "all")
        case "viewportTexture":
            if let id=body["id"] as? String,UUID(uuidString:id) != nil,
               let path=body["path"] as? String,path.utf8.count<=4096 {
                let source=currentFile
                viewportTextureQueue.async { [weak self] in
                    let data=viewportTexturePNG(path,modelURL:source)?.base64EncodedString() ?? ""
                    DispatchQueue.main.async { [weak self] in
                        guard let self, self.currentFile?.deletingLastPathComponent()==source?.deletingLastPathComponent() else { return }
                        self.call("viewportTextureEvent",[id,data])
                    }
                }
            }
        case "raytrace":
            if let id=body["id"] as? String,let scene=body["scene"] as? String {
                viewportRenderer.start(id:id,json:scene,modelURL:currentFile){[weak self] id,state,data in self?.call("raytraceEvent",[id,state,data])}
            }
        case "cancelRaytrace":
            if let id=body["id"] as? String{viewportRenderer.cancel(id)}
        case "renderBatch": renderBatch(body)
        case "render":
            if let id=body["id"] as? String, let scene=body["scene"] as? String {
                renderer.start(id:id,json:scene,modelURL:currentFile) { [weak self] id,state,data in self?.call("renderEvent",[id,state,data]) }
            }
        case "cancelRender":
            if let id=body["id"] as? String { if batchID==id { batchID=nil }; renderer.cancel(id); call("renderEvent",[id,"cancelled",""]) }
        case "alerterChooseSound": chooseAlerterSound()
        case "alerterPlaySound":
            if let kind = body["kind"] as? String { playAlerterSound(kind) }
        case "worksessionAttach": attachWorksessionFiles()
        case "worksessionActivate":
            if let token = body["token"] as? String { activateWorksessionModel(token) }
        case "worksessionOpen": openPanel("worksession")
        case "worksessionSave": saveWorksession(body)
        case "worksessionRelease":
            if let token=body["token"] as? String { releaseWorksessionModel(token) }
        case "export": exportFile(body)
        case "exportLayouts": exportLayoutFiles(body)
        case "extensions":
            if let json = body["json"] as? String { extensionPreferences.set(json, forKey:"traca.extensions.v1") }
        case "save": save(body)
        case "failure": showError(body["message"] as? String ?? "Error de càrrega.")
        default: break
        }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard webView === web, action.targetFrame == nil, (action.request.url?.absoluteString ?? "about:blank") == "about:blank" else { return nil }
        let viewport = ViewportWindow(configuration: configuration, near: window, features:windowFeatures) { [weak self] closed in
            self?.viewportWindows.removeAll { $0 === closed }
        }
        viewportWindows.append(viewport)
        return viewport.web
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.targetFrame == nil && navigationAction.request.url?.absoluteString == "about:blank" {
            decisionHandler(.allow); return
        }
        let url = navigationAction.request.url?.standardizedFileURL
        decisionHandler(url == resources.appendingPathComponent("index.html").standardizedFileURL ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { showError(error.localizedDescription) }
    func application(_ application: NSApplication, open urls: [URL]) {
        let target=activeDocument ?? EditorApp.documents.values.first ?? self
        target.pendingFiles.append(contentsOf:urls);target.openNextFile()
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { let result = confirmReplace(); closing = result; return result }
    func applicationWillTerminate(_ notification: Notification) { for d in EditorApp.documents.values {d.renderer.cancel();d.viewportRenderer.cancel()} }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply { EditorApp.documents.values.allSatisfy{$0.closing || $0.confirmReplace()} ? .terminateNow : .terminateCancel }
}

private final class GeometryKernelHandler: NSObject, WKScriptMessageHandlerWithReply {
    let resources: URL
    let queue = DispatchQueue(label: "local.tracacad.geometry", qos: .userInitiated)
    private let linkedFiles: LinkedModelFiles20
    init(resources: URL, linkedFiles: LinkedModelFiles20) {
        self.resources = resources
        self.linkedFiles = linkedFiles
    }
    private func textObjectOutlines(_ body: [String: Any]) -> [String:Any]? {
        guard let text=body["text"] as? String, text.utf16.count<=4096,
              let name=body["font"] as? String,
              let height=body["height"] as? Double, height.isFinite, height>0,
              let align=body["align"] as? String else { return nil }
        let lineScale=body["lineScale"] as? Double ?? 1
        let spacing=body["spacing"] as? Double ?? 0
        let smallCaps=body["smallCaps"] as? Bool == true
        let smallCapsScale=body["smallCapsScale"] as? Double ?? 80
        guard lineScale.isFinite,lineScale>0,spacing.isFinite,
              !smallCaps || smallCapsScale.isFinite && smallCapsScale>0 && smallCapsScale<=100 else {return nil}
        let bold=body["bold"] as? Bool == true,italic=body["italic"] as? Bool == true
        let font:CTFont,fontName:String
        if let encoded=body["fontData"] as? String,!encoded.isEmpty {
            guard encoded.utf8.count<=11184812,let bytes=Data(base64Encoded:encoded),bytes.count<=8*1024*1024,
                  let provider=CGDataProvider(data:bytes as CFData),let graphics=CGFont(provider) else {return nil}
            let regular=CTFontCreateWithGraphicsFont(graphics,1000,nil,nil)
            var symbolic:CTFontSymbolicTraits=[]
            if bold {symbolic.insert(.traitBold)}
            if italic {symbolic.insert(.traitItalic)}
            if symbolic.isEmpty {font=regular}
            else {
                guard let modified=CTFontCreateCopyWithSymbolicTraits(regular,1000,nil,symbolic,symbolic) else {return nil}
                font=modified
            }
            fontName=CTFontCopyFamilyName(font) as String
        } else {
            var traits:NSFontTraitMask=[]
            if bold {traits.insert(.boldFontMask)}
            if italic {traits.insert(.italicFontMask)}
            guard let regular=NSFont(name:name,size:1000) ??
                    NSFontManager.shared.font(withFamily:name,traits:[],weight:5,size:1000) else {return nil}
            let selected=traits.isEmpty ? regular : NSFontManager.shared.convert(regular,toHaveTrait:traits)
            font=CTFontCreateWithName(selected.fontName as CFString,1000,nil)
            fontName=name
        }
        let knownStrokeFonts=["MecSoft_Font-1","SLFRHNArchitect-Regular"]
        let singleStroke=knownStrokeFonts.contains(CTFontCopyPostScriptName(font) as String)
        let engraving=body["output"] as? String=="curves" && (singleStroke || body["engraving"] as? Bool == true)
        let capHeight=max(CTFontGetCapHeight(font),1), scale=height/capHeight
        let lineStep=1.6*capHeight*lineScale
        let letterSpacing=spacing/scale
        let plainLines=text.replacingOccurrences(of:"\r\n",with:"\n").components(separatedBy:.newlines)
        let lines=body["lines"] as? [[[String:String]]] ?? plainLines.map{[["text":$0]]}
        let bottom = -Double(lines.count-1)*lineStep
        let vertical=body["vertical"] as? String
        let verticalOffset=vertical=="bottom" ? -bottom : vertical=="middle" ? -(capHeight+bottom)/2 : -capHeight
        var attributes:[NSAttributedString.Key:Any]=[.font:font]
        if body["kerning"] as? Bool != true {attributes[.kern]=0}
        func shape(_ string:String) -> (outlines:[[[[Double]]]],width:Double) {
            var result=[[[[Double]]]]()
            var shaped=string,reduced=Set<Int>()
            if smallCaps {
                shaped=""
                var location=0
                for letter in string {
                    let piece=letter.isLowercase ? letter.uppercased():String(letter)
                    let end=location+piece.utf16.count
                    if letter.isLowercase {reduced.formUnion(location..<end)}
                    shaped+=piece
                    location=end
                }
            }
            let attributed=NSAttributedString(string:shaped,attributes:attributes)
            let line=CTLineCreateWithAttributedString(attributed)
            var guides=[(font:CTFont,glyph:CGGlyph,position:CGPoint,index:Int,ratio:Double,reduction:Double)]()
            var clusters=[CFIndex:Int]()
            for run in CTLineGetGlyphRuns(line) as! [CTRun] {
                let count=CTRunGetGlyphCount(run)
                guard count>0 else {continue}
                let attributes=CTRunGetAttributes(run) as NSDictionary
                let runFont=attributes[kCTFontAttributeName] as! CTFont
                var glyphs=[CGGlyph](repeating:0,count:count),positions=[CGPoint](repeating:.zero,count:count)
                CTRunGetGlyphs(run,CFRange(),&glyphs)
                CTRunGetPositions(run,CFRange(),&positions)
                var indices=[CFIndex](repeating:0,count:count)
                CTRunGetStringIndices(run,CFRange(),&indices)
                var widths=[CGSize](repeating:.zero,count:count)
                if smallCaps {CTFontGetAdvancesForGlyphs(runFont,.horizontal,glyphs,&widths,count)}
                for i in glyphs.indices {
                    let index=indices[i],ratio=reduced.contains(index) ? smallCapsScale/100 : 1
                    if clusters[index]==nil {clusters[index]=clusters.count}
                    guides.append((runFont,glyphs[i],positions[i],index,ratio,widths[i].width*(1-ratio)))
                }
            }
            let adjustment=guides.reduce(0.0){$0+$1.reduction}
            let width=CTLineGetTypographicBounds(line,nil,nil,nil)+Double(max(0,clusters.count-1))*letterSpacing-adjustment
            var reduction=0.0
            for guide in guides {
                let shift=Double(clusters[guide.index] ?? 0)*letterSpacing-reduction
                reduction+=guide.reduction
                guard let path=CTFontCreatePathForGlyph(guide.font,guide.glyph,nil) else {continue}
                var contours=[[[Double]]](), contour=[[Double]]()
                path.applyWithBlock { pointer in
                    let element=pointer.pointee, operation: Double, count: Int
                    switch element.type {
                    case .moveToPoint: operation=0;count=1
                    case .addLineToPoint: operation=1;count=1
                    case .addQuadCurveToPoint: operation=2;count=2
                    case .addCurveToPoint: operation=3;count=3
                    case .closeSubpath:
                        if !contour.isEmpty {contours.append(contour);contour=[]}
                        return
                    @unknown default: return
                    }
                    if operation==0 && !contour.isEmpty {contours.append(contour);contour=[]}
                    var command=[operation]
                    for i in 0..<count {
                        let p=element.points[i]
                        command += [p.x*guide.ratio+guide.position.x+shift,
                                    p.y*guide.ratio+guide.position.y]
                    }
                    contour.append(command)
                }
                if !contour.isEmpty {contours.append(contour)}
                if !contours.isEmpty {result.append(contours)}
            }
            return (result,width)
        }

        func position(_ outlines:[[[[Double]]]], x:Double, y:Double, ratio:Double=1) -> [[[[Double]]]] {
            outlines.map { glyph in glyph.map { contour in contour.map { command in
                var moved=command
                for i in stride(from:1,to:moved.count,by:2) {
                    moved[i]=command[i]*ratio+x
                    moved[i+1]=command[i+1]*ratio+y
                }
                return moved
            } } }
        }
        let fractionScale=0.7
        let separator=max(1,ceil(CTFontGetUnderlineThickness(font)))
        let midline=capHeight/2
        func fraction(_ numerator:String,_ denominator:String) -> (outlines:[[[[Double]]]],width:Double) {
            func metrics(_ string:String) -> (outlines:[[[[Double]]]],left:Double,width:Double,top:Double) {
                let (outlines,_)=shape(string)
                let coordinates=outlines.flatMap{$0}.flatMap{$0}.flatMap{Array($0.dropFirst())}
                let x=stride(from:0,to:coordinates.count,by:2).map{coordinates[$0]}
                let ys=stride(from:1,to:coordinates.count,by:2).map{coordinates[$0]}
                let minX=x.min() ?? 0,maxX=x.max() ?? 0,maxY=ys.max() ?? 0
                return (outlines,minX*fractionScale,(maxX-minX)*fractionScale,maxY*fractionScale)
            }
            let top=metrics(numerator),bottom=metrics(denominator)
            let innerWidth=max(top.width,bottom.width)+2*separator
            let advance=innerWidth+separator
            let first=position(top.outlines,x:(innerWidth-top.width)/2-top.left,
                               y:midline+1.5*separator,ratio:fractionScale)
            let second=position(bottom.outlines,x:(innerWidth-bottom.width)/2-bottom.left,
                                y:midline-1.5*separator-bottom.top,ratio:fractionScale)
            let low=midline-separator/2,high=midline+separator/2
            let bar:[[Double]]=[[0,0,low],[1,advance,low],[1,advance,high],[1,0,high]]
            return ([first.flatMap{$0}+second.flatMap{$0}+[bar]],advance)
        }
        var result=[[[[Double]]]]()
        for (row,runs) in lines.enumerated() {
            var glyphs=[[[[Double]]]](),width=0.0
            for (index,run) in runs.enumerated() {
                let part:(outlines:[[[[Double]]]],width:Double)
                if let string=run["text"] {part=shape(string)}
                else if let top=run["top"],let bottom=run["bottom"] {part=fraction(top,bottom)}
                else {return nil}
                if index>0 {width+=letterSpacing}
                glyphs+=position(part.outlines,x:width,y:0)
                width+=part.width
            }
            let offset=align=="center" ? -width/2 : align=="right" ? -width : 0
            result+=position(glyphs,x:offset,y:verticalOffset-Double(row)*lineStep).map { glyph in
                glyph.map { contour in contour.map { command in
                    [command[0]]+command.dropFirst().map{$0*scale}
                } }
            }
        }
        return ["outlines":result,"font":fontName,"engraving":engraving]
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        if message.frameInfo.isMainFrame,
           message.frameInfo.request.url?.standardizedFileURL==resources.appendingPathComponent("index.html").standardizedFileURL,
           let body=message.body as? [String:Any],body["operation"] as? String=="text-object-outlines" {
            if let outlines=textObjectOutlines(body) {replyHandler(outlines,nil)}
            else {replyHandler(nil,"El text o la font instal·lada no són vàlids.")}
            return
        }
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.standardizedFileURL == resources.appendingPathComponent("index.html").standardizedFileURL,
              let body = message.body as? [String: Any], let operation = body["operation"] as? String, ["read-custom-meshes","extract-custom-mapping","match-mapping","apply-custom-mapping","apply-ocs-mapping","apply-surface-mapping","remove-mapping-channel","remove-render-contents","brep-invalid-faces","surface-seam","divide-surface-creases","rebuild-brep-edges","layout-read","layout-signatures","layout-write","section-views-write","section-clip-write","section-styles-detach","section-styles-attach","section-styles-read","section-styles-edit","paste-named-section-objects","layout-export","layout-import","layout-change-space","purge-unused","hatch-read-lines","hatch-write-lines","mesh-to-subd","refine-subd","crease-subd","smooth-subd","subd-edge-weights","subd-repair","subd-expand-strip","subd-knife","subd-corner-vertices","subd-bevel-net","subd-reflect-net","subd-pack-grid","mesh-add-ngons","mesh-delete-ngons","subd-color-packs","refresh-embedded-block"].contains(operation),
              let archive = body["geometry"] as? [String: Any], let version = archive["archive3dm"] as? Int, (2...90).contains(version),
              let library = archive["opennurbs"] as? Int, Int(Int32.min)...Int(UInt32.max) ~= library,
              let encoded = archive["data"] as? String, encoded.utf8.count <= 178956972,
              let bytes = Data(base64Encoded: encoded), !bytes.isEmpty, bytes.count <= 134217728 else {
            replyHandler(nil, "La petició de geometria no és vàlida."); return
        }
        let parameter: Int
        var faceBytes = Data()
        var mappingMeshIDs: [String] = []
        let namedSections = operation == "section-styles-detach" || operation == "section-styles-attach"
        let editNamedStyle = operation == "section-styles-edit"
        let listNamedStyles = operation == "section-styles-read"
        let readNamedBoundaries = operation == "layout-read" && body["namedSectionStyles"] as? Bool == true
        let useGeometry9 = namedSections || editNamedStyle || listNamedStyles || (version == 90 && (readNamedBoundaries ||
            ["layout-import","purge-unused","paste-named-section-objects","refresh-embedded-block","rebuild-brep-edges","divide-surface-creases"].contains(operation)))
        if useGeometry9 {
            guard #available(macOS 14, *) else {
                replyHandler(nil,"Els estils de secció amb nom necessiten macOS 14."); return
            }
        }
        let mappingEdit = operation == "extract-custom-mapping" || operation == "match-mapping" || operation == "apply-custom-mapping" || operation == "apply-ocs-mapping" || operation == "apply-surface-mapping" || operation == "remove-mapping-channel"
        if operation == "read-custom-meshes" {
            guard let ids=body["ids"] as? [String], (1...256).contains(ids.count), Set(ids).count==ids.count,
                  ids.allSatisfy({UUID(uuidString:$0) != nil}) else {
                replyHandler(nil,"Els identificadors de les malles de projecció no són vàlids."); return
            }
            mappingMeshIDs=ids
            parameter=ids.count
        } else if mappingEdit || operation == "remove-render-contents" {
            if mappingEdit {
                guard let value=body["channel"] as? Int, (value>0 || (operation=="match-mapping" && value==0)), var channel=Int32(exactly:value) else {
                    replyHandler(nil,"Cal un canal de textura enter i positiu."); return
                }
                withUnsafeBytes(of:&channel) {faceBytes.append(contentsOf:$0)}
                if operation == "extract-custom-mapping" {
                    guard let index=body["layer"] as? Int, index>=0, var layer=Int32(exactly:index) else {
                        replyHandler(nil,"Cal una capa de destinació vàlida."); return
                    }
                    withUnsafeBytes(of:&layer) {faceBytes.append(contentsOf:$0)}
                }
                if operation == "apply-custom-mapping" || operation == "match-mapping" {
                    guard let name=body["source"] as? String,let id=UUID(uuidString:name) else {
                        replyHandler(nil,"Cal un objecte de referència."); return
                    }
                    var raw=id.uuid
                    withUnsafeBytes(of:&raw) {faceBytes.append(contentsOf:$0)}
                }
                if operation == "apply-ocs-mapping" {
                    guard channel==100000, let frame=body["frame"] as? [Double], frame.count==9,
                          frame.allSatisfy({$0.isFinite}) else {
                        replyHandler(nil,"Calen l’origen i dos punts per orientar la textura."); return
                    }
                    frame.withUnsafeBufferPointer {faceBytes.append(contentsOf:UnsafeRawBufferPointer($0))}
                }
            }
            guard let names=body["ids"] as? [String], (1...150000).contains(names.count) else {
                replyHandler(nil,"Cal indicar els identificadors dels elements."); return
            }
            let ids=names.compactMap(UUID.init(uuidString:))
            guard ids.count==names.count, Set(ids).count==ids.count else {
                replyHandler(nil,"Els identificadors són invàlids."); return
            }
            for id in ids {
                var raw=id.uuid
                withUnsafeBytes(of:&raw) { faceBytes.append(contentsOf:$0) }
            }
            parameter=ids.count
        } else if operation == "layout-write" {
            guard let count=body["count"] as? Int, (1...128).contains(count),
                  let encoded=body["payload"] as? String, encoded.utf8.count<=11184812,
                  let payload=Data(base64Encoded:encoded), !payload.isEmpty, payload.count<=8388608 else {
                replyHandler(nil,"Les dades de pàgina són invàlides."); return
            }
            parameter=count
            faceBytes=payload
        } else if operation == "section-views-write" {
            guard let count = body["count"] as? Int, (1...8192).contains(count),
                  let encoded = body["payload"] as? String, encoded.utf8.count <= 1234264,
                  let payload = Data(base64Encoded: encoded), payload.count == 113 * count else {
                replyHandler(nil, "Les dades de les vistes de secció són invàlides."); return
            }
            parameter = count
            faceBytes = payload
        } else if operation == "section-clip-write" {
            guard let count = body["count"] as? Int, (1...8192).contains(count),
                  let encoded = body["payload"] as? String, encoded.utf8.count <= 11184812,
                  let payload = Data(base64Encoded: encoded),
                  (60 * count...8388608).contains(payload.count) else {
                replyHandler(nil, "Les propietats dels plans de retall són invàlides."); return
            }
            parameter = count
            faceBytes = payload
        } else if operation == "layout-export" {
            guard let count=body["count"] as? Int, (1...128).contains(count),
                  let encoded=body["payload"] as? String, encoded.utf8.count==48*count,
                  let ids=Data(base64Encoded:encoded), ids.count==36*count else {
                replyHandler(nil,"La selecció de plànols és invàlida."); return
            }
            parameter=count
            faceBytes=ids
        } else if operation == "layout-import" {
            guard let count=body["count"] as? Int, (1...128).contains(count),
                  let encoded=body["payload"] as? String, encoded.utf8.count==48*count,
                  let ids=Data(base64Encoded:encoded), ids.count==36*count,
                  let value=body["source"] as? String, value.utf8.count<=89478488,
                  let source=Data(base64Encoded:value), (32...67108864).contains(source.count),
                  source.starts(with:Data("3D Geometry File Format ".utf8)) else {
                replyHandler(nil,"La selecció o el fitxer de plànols no és vàlid."); return
            }
            parameter=count
            var size=UInt32(source.count).littleEndian
            withUnsafeBytes(of:&size) { faceBytes.append(contentsOf:$0) }
            faceBytes+=ids
            faceBytes+=source
        } else if operation == "surface-seam" {
            guard let directions=body["directions"] as? Int, (1...3).contains(directions),
                  let uv=body["uv"] as? [Double], uv.count==2, uv.allSatisfy({$0.isFinite}) else {
                replyHandler(nil,"Falten les coordenades o la direcció de la costura."); return
            }
            parameter=directions
            for value in uv {
                var bits=value.bitPattern.littleEndian
                withUnsafeBytes(of:&bits) {faceBytes.append(contentsOf:$0)}
            }
        } else if operation == "divide-surface-creases" {
            guard let modes=body["modes"] as? Int, (0...3).contains(modes),
                  let angle=body["angle"] as? Double, angle>0, angle<Double.pi else {
                replyHandler(nil,"Les opcions de divisió de la superfície no són vàlides."); return
            }
            parameter=modes
            var bits=angle.bitPattern.littleEndian
            withUnsafeBytes(of:&bits) { faceBytes.append(contentsOf:$0) }
        } else if operation == "rebuild-brep-edges" {
            guard let ids=body["ids"] as? [String], (1...4096).contains(ids.count),
                  Set(ids).count==ids.count, ids.allSatisfy({UUID(uuidString:$0) != nil}),
                  let tolerance=body["tolerance"] as? Double, tolerance.isFinite, tolerance>0 else {
                replyHandler(nil,"La selecció o la tolerància de les arestes no és vàlida."); return
            }
            parameter=ids.count
            var bits=tolerance.bitPattern.littleEndian
            withUnsafeBytes(of:&bits) {faceBytes.append(contentsOf:$0)}
            for id in ids {faceBytes.append(contentsOf:id.utf8)}
        } else if operation == "refresh-embedded-block" {
            guard let target=body["definition"] as? String, UUID(uuidString:target) != nil,
                  let token=body["sourceLink"] as? String, UUID(uuidString:token) != nil,
                  let folder=linkedFiles.sourceFolder(token), folder.path.utf8.count<=4096,
                  let encoded=body["source"] as? String, encoded.utf8.count<=89478488,
                  let source=Data(base64Encoded:encoded), (32...67108864).contains(source.count),
                  source.starts(with:Data("3D Geometry File Format ".utf8)),
                  let rootChildren=body["rootChildren"] as? [[String:Any]],
                  let nested=body["nestedSources"] as? [[String:Any]], nested.count<128 else {
                replyHandler(nil,"La definició o el fitxer de bloc no és vàlid."); return
            }
            parameter=1
            var size=UInt32(source.count).littleEndian
            withUnsafeBytes(of:&size) { faceBytes.append(contentsOf:$0) }
            faceBytes+=Data(target.utf8)
            faceBytes+=source
            let path=Data(folder.path.utf8)
            var pathSize=UInt32(path.count).littleEndian
            withUnsafeBytes(of:&pathSize) { faceBytes.append(contentsOf:$0) }
            faceBytes+=path
            func appendCount(_ count: Int) {
                var word=UInt32(count).littleEndian
                withUnsafeBytes(of:&word) {faceBytes.append(contentsOf:$0)}
            }
            appendCount(nested.count)
            var edges=[rootChildren], linkedBytes=source.count
            for record in nested {
                guard let token=record["token"] as? String,UUID(uuidString:token) != nil,
                      let folder=linkedFiles.sourceFolder(token),folder.path.utf8.count<=4096,
                      let encoded=record["source"] as? String,encoded.utf8.count<=89478488,
                      let linked=Data(base64Encoded:encoded),(32...67108864).contains(linked.count),
                      linked.starts(with:Data("3D Geometry File Format ".utf8)),
                      linkedBytes+linked.count<=128*1024*1024,
                      let children=record["children"] as? [[String:Any]] else {
                    replyHandler(nil,"Falten fitxers vinculats o superen el límit d’importació.");return
                }
                linkedBytes+=linked.count
                appendCount(linked.count)
                faceBytes+=linked
                let path=Data(folder.path.utf8)
                appendCount(path.count)
                faceBytes+=path
                edges.append(children)
            }
            guard edges.reduce(0,{$0+$1.count})<=4096 else {
                replyHandler(nil,"Hi ha massa referències de bloc niades.");return
            }
            for children in edges {
                var identifiers=Set<UUID>()
                appendCount(children.count)
                for child in children {
                    guard let text=child["definition"] as? String,let id=UUID(uuidString:text),identifiers.insert(id).inserted,
                          let index=child["source"] as? Int,index>0,index<=nested.count else {
                        replyHandler(nil,"Hi ha una referència de bloc niada invàlida.");return
                    }
                    faceBytes+=Data(text.utf8)
                    appendCount(index)
                }
            }
        } else if operation == "paste-named-section-objects" {
            guard version == 90, let count=body["count"] as? Int, (1...65536).contains(count),
                  let ids=body["objects"] as? String, ids.utf8.count==72*count,
                  let layer=body["layer"] as? String, UUID(uuidString:layer) != nil,
                  let offset=body["offset"] as? [Double], offset.count==3, offset.allSatisfy({$0.isFinite}),
                  let encoded=body["source"] as? String, encoded.utf8.count<=89478488,
                  let source=Data(base64Encoded:encoded), (32...67108864).contains(source.count),
                  source.prefix(32) == Data("3D Geometry File Format       90".utf8) else {
                replyHandler(nil,"Els objectes del porta-retalls 3DM no són vàlids."); return
            }
            parameter=count
            var length=UInt32(source.count).littleEndian
            withUnsafeBytes(of:&length) { faceBytes.append(contentsOf:$0) }
            faceBytes+=Data(layer.utf8)
            for coordinate in offset {
                var value=coordinate.bitPattern.littleEndian
                withUnsafeBytes(of:&value) { faceBytes.append(contentsOf:$0) }
            }
            faceBytes+=Data(ids.utf8)
            faceBytes+=source
        } else if editNamedStyle || listNamedStyles {
            guard version == 90, bytes.prefix(32) == Data("3D Geometry File Format       90".utf8) else {
                replyHandler(nil,"Cal un fitxer 3DM v9 per editar els estils de secció."); return
            }
            parameter = editNamedStyle ? 1 : 0
            if editNamedStyle {
                let action = body["action"] as? String ?? "edit"
                guard ["edit","create","assign"].contains(action),
                      let id = body["id"] as? String, id.utf8.count == 36, UUID(uuidString:id) != nil else {
                    replyHandler(nil,"L’estil o l’operació no són vàlids."); return
                }
                if action == "assign" {
                    guard let target = body["target"] as? String, ["O","L"].contains(target),
                          let targets = body["targets"] as? [String],
                          (1...(target == "L" ? 1 : 256)).contains(targets.count),
                          targets.allSatisfy({$0.utf8.count == 36 && UUID(uuidString:$0) != nil}),
                          Set(targets.map { $0.lowercased() }).count == targets.count else {
                        replyHandler(nil,"Les destinacions de l’estil de secció no són vàlides."); return
                    }
                    faceBytes = Data(("="+id+target+targets.joined()).utf8)
                } else {
                    guard let width = body["width"] as? Double, width.isFinite,
                          (0.01...100).contains(width) else {
                        replyHandler(nil,"El gruix no és vàlid."); return
                    }
                    faceBytes = Data(((action == "create" ? "+" : "")+id).utf8)
                    var value = width.bitPattern.littleEndian
                    withUnsafeBytes(of:&value) { faceBytes.append(contentsOf:$0) }
                    if body["color"] is NSNull {
                        faceBytes.append(contentsOf:[0,0,0,0])
                    } else {
                        guard let color = body["color"] as? String, color.utf8.count == 7, color.first == "#",
                              let rgb = UInt32(color.dropFirst(),radix:16), rgb <= 0xffffff else {
                            replyHandler(nil,"El color de vora no és vàlid."); return
                        }
                        faceBytes.append(contentsOf:[1,UInt8(rgb >> 16),UInt8((rgb >> 8) & 255),UInt8(rgb & 255)])
                    }
                    if action == "create" {
                        guard let name = body["name"] as? String, (1...128).contains(name.utf8.count),
                              name == name.trimmingCharacters(in:.whitespacesAndNewlines),
                              name.utf8.allSatisfy({$0 >= 32 && $0 != 127}) else {
                            replyHandler(nil,"El nom de l’estil no és vàlid."); return
                        }
                        faceBytes.append(contentsOf:name.utf8)
                    }
                }
            }
        } else if namedSections {
            guard version == 90, bytes.prefix(32) == Data("3D Geometry File Format       90".utf8) else {
                replyHandler(nil,"Cal un fitxer 3DM v9 per traspassar els estils de secció."); return
            }
            let copies = body["copies"] as? String ?? ""
            let count = copies.utf8.count / 72
            guard count <= 65536, copies.utf8.count == count * 72, operation == "section-styles-attach" || count == 0 else {
                replyHandler(nil,"Les referències dels estils de les còpies no són vàlides."); return
            }
            parameter = count
            if operation == "section-styles-attach" {
                guard let value=body["source"] as? String, value.utf8.count<=89478488,
                      let source=Data(base64Encoded:value), (32...67108864).contains(source.count),
                      source.prefix(32) == Data("3D Geometry File Format       90".utf8) else {
                    replyHandler(nil,"El fitxer d’origen dels estils de secció no és vàlid."); return
                }
                var size=UInt32(source.count).littleEndian
                withUnsafeBytes(of:&size) { faceBytes.append(contentsOf:$0) }
                faceBytes+=source
                faceBytes+=Data(copies.utf8)
            }
        } else if operation == "layout-change-space" {
            guard let count=body["count"] as? Int, (1...1024).contains(count),
                  let encoded=body["payload"] as? String, encoded.utf8.count<=98404,
                  let bytes=Data(base64Encoded:encoded), bytes.count==73+72*count else {
                replyHandler(nil,"La selecció del canvi d’espai és invàlida."); return
            }
            parameter=count
            faceBytes=bytes
        } else if operation == "purge-unused" {
            guard let categories=body["categories"] as? Int, (1...511).contains(categories),
                  let active=body["active"] as? String, let id=UUID(uuidString:active) else {
                replyHandler(nil,"Cal indicar què vols eliminar i la capa activa."); return
            }
            parameter=categories
            faceBytes=Data(id.uuidString.utf8)
        } else if operation == "layout-read" || operation == "layout-signatures" || operation == "hatch-read-lines" || operation == "brep-invalid-faces" {
            parameter = 0
        } else if operation == "hatch-write-lines" {
            guard let count = body["count"] as? Int, (1...8192).contains(count),
                  let encodedLines = body["payload"] as? String, encodedLines.utf8.count <= 24_000_000,
                  let lines = Data(base64Encoded: encodedLines), lines.count >= 44*count,
                  lines.count <= (44 + 256*8)*count else {
                replyHandler(nil,"Les línies del patró de trama són invàlides."); return
            }
            parameter = count
            faceBytes = lines
        } else if ["subd-corner-vertices","subd-bevel-net","subd-reflect-net","subd-pack-grid"].contains(operation) {
            guard let text = body["objectId"] as? String, let id = UUID(uuidString:text),
                  let count = body["count"] as? Int, (1...150000).contains(count),
                  let encoded = body["payload"] as? String, encoded.utf8.count <= 44739244,
                  let payload = Data(base64Encoded:encoded), !payload.isEmpty, payload.count <= 33554432,
                  operation != "subd-corner-vertices" || (count == 2 && payload.count == 8),
                  operation != "subd-pack-grid" || payload.count == count * 44 else {
                replyHandler(nil,"La selecció de components o les dades de topologia no són vàlides."); return
            }
            parameter = count
            var uuid = id.uuid
            withUnsafeBytes(of:&uuid) { faceBytes.append(contentsOf:$0) }
            faceBytes.append(payload)
        } else if ["mesh-add-ngons","mesh-delete-ngons","subd-color-packs","subd-repair"].contains(operation) {
            guard let text = body["objectId"] as? String, let id = UUID(uuidString:text) else {
                replyHandler(nil,"Identificador de malla o SubD invàlid."); return
            }
            if operation == "subd-repair" {
                guard let flags = body["flags"] as? Int, (0...3).contains(flags) else {
                    replyHandler(nil,"Opcions de reparació SubD invàlides."); return
                }
                parameter = flags
            } else { parameter = 0 }
            var uuid = id.uuid
            withUnsafeBytes(of: &uuid) { faceBytes.append(contentsOf: $0) }
            if operation == "mesh-add-ngons" {
                guard let tolerance = body["tolerance"] as? Double, tolerance.isFinite, tolerance > 0 else {
                    replyHandler(nil,"La tolerància del document ha de ser positiva."); return
                }
                var bits = tolerance.bitPattern.littleEndian
                withUnsafeBytes(of: &bits) { faceBytes.append(contentsOf: $0) }
            }
        } else if operation == "subd-expand-strip" || operation == "subd-knife" {
            let knife = operation == "subd-knife"
            guard let text = body["objectId"] as? String, let id = UUID(uuidString:text),
                  let cuts = body["cuts"] as? [[Double]], let panels = body["panels"] as? [[Int]],
                  (1...150000).contains(cuts.count), (1...150000).contains(panels.count),
                  cuts.allSatisfy({ $0.count == 2 && $0[0].isFinite && $0[0].rounded() == $0[0] &&
                    $0[0] >= 1 && $0[0] <= Double(Int32.max) && $0[1].isFinite &&
                    (knife ? ($0[1] == -1 || ($0[1] > 0 && $0[1] < 1)) : ($0[1] >= 0.05-1e-12 && $0[1] <= 0.95+1e-12)) }),
                  panels.allSatisfy({ $0.count == 3 && (1...Int(Int32.max)).contains($0[0]) &&
                    (0..<cuts.count).contains($0[1]) && (0..<cuts.count).contains($0[2]) && $0[1] != $0[2] }),
                  Set(cuts.map({ ($0[1] == -1 ? -1 : 1) * Int($0[0]) })).count == cuts.count, Set(panels.map({$0[0]})).count == panels.count else {
                replyHandler(nil,"La llista d’arestes i cares per dividir és invàlida."); return
            }
            let bends = body["bends"] as? [[[Double]]] ?? []
            if knife && (bends.count != panels.count || bends.contains(where: { $0.count > 4096 }) ||
                bends.reduce(0, { $0 + $1.count }) > 150000 || bends.contains(where: { $0.contains(where: { $0.count != 3 || !$0.allSatisfy(\.isFinite) }) })) {
                replyHandler(nil,"Els punts interiors del tall no són vàlids."); return
            }
            parameter = cuts.count
            var uuid = id.uuid
            withUnsafeBytes(of: &uuid) { faceBytes.append(contentsOf: $0) }
            func writeID(_ n: Int) {
                var bits = UInt32(n).littleEndian
                withUnsafeBytes(of: &bits) { faceBytes.append(contentsOf: $0) }
            }
            for c in cuts {
                writeID(Int(c[0]))
                var bits = c[1].bitPattern.littleEndian
                withUnsafeBytes(of: &bits) { faceBytes.append(contentsOf: $0) }
            }
            writeID(panels.count)
            for (i,p) in panels.enumerated() {
                for n in p { writeID(n) }
                if knife {
                    writeID(bends[i].count)
                    for point in bends[i] { for coordinate in point {
                        var value=coordinate.bitPattern.littleEndian
                        withUnsafeBytes(of:&value) { faceBytes.append(contentsOf:$0) }
                    } }
                }
            }
        } else if operation != "mesh-to-subd" {
            guard let text = body["objectId"] as? String, let id = UUID(uuidString:text), let ids = body[operation == "refine-subd" ? "faces" : "edges"] as? [Int], (1...150000).contains(ids.count),
                  ids.allSatisfy({ (1...Int(Int32.max)).contains($0) }), Set(ids).count == ids.count else {
                replyHandler(nil,"La llista de components SubD és invàlida."); return
            }
            parameter = ids.count
            var uuid = id.uuid
            withUnsafeBytes(of: &uuid) { faceBytes.append(contentsOf: $0) }
            var weights: [[Double]] = []
            if operation == "subd-edge-weights" {
                guard let pairs = body["weights"] as? [[Double]], pairs.count == ids.count,
                      pairs.allSatisfy({ $0.count == 2 && $0.allSatisfy({ $0.isFinite && (0...100).contains($0) }) }) else {
                    replyHandler(nil,"Els pesos de cresta han d’estar entre 0 i 100 per a cada extrem."); return
                }
                weights = pairs
            }
            for (i, id) in ids.enumerated() {
                var value = UInt32(id).littleEndian
                withUnsafeBytes(of: &value) { faceBytes.append(contentsOf: $0) }
                if !weights.isEmpty {
                    for weight in weights[i] {
                        var value = weight.bitPattern.littleEndian
                        withUnsafeBytes(of: &value) { faceBytes.append(contentsOf: $0) }
                    }
                }
            }
        } else {
            guard let preset = body["preset"] as? Int, (0...3).contains(preset) else {
                replyHandler(nil,"Els paràmetres SubD són invàlids."); return
            }
            parameter = preset
        }
        let inputBytes = bytes + faceBytes
        let helperArguments = operation == "read-custom-meshes" ? [operation,String(bytes.count)]+mappingMeshIDs : [operation,String(version),String(library),String(parameter),String(bytes.count)]
        let helperName = useGeometry9 ? "TracaGeometry9" : "TracaGeometry"
        let helper = resources.deletingLastPathComponent().appendingPathComponent("Helpers/" + helperName)
        queue.async {
            do {
                let manager = FileManager.default, dir = manager.temporaryDirectory.appendingPathComponent("traca-subd-" + UUID().uuidString)
                try manager.createDirectory(at: dir, withIntermediateDirectories: true)
                defer { try? manager.removeItem(at: dir) }
                let input = dir.appendingPathComponent("entrada"), output = dir.appendingPathComponent("sortida")
                try inputBytes.write(to: input); manager.createFile(atPath: output.path, contents: nil)
                let src = try FileHandle(forReadingFrom: input), dest = try FileHandle(forWritingTo: output)
                defer { try? src.close(); try? dest.close() }
                let process = Process(); process.executableURL = helper
                process.arguments = helperArguments
                process.standardInput = src; process.standardOutput = dest; process.standardError = FileHandle.nullDevice
                try process.run(); process.waitUntilExit()
                if operation == "divide-surface-creases", process.terminationReason == .exit, process.terminationStatus == 10 {
                    DispatchQueue.main.async { replyHandler(["unsupported":true],nil) }
                    return
                }
                guard process.terminationStatus == 0 else {
                    let message: String?
                    switch operation {
                    case "layout-write": message = "No s’han pogut escriure els detalls al 3DM."
                    case "section-views-write": message = "No s’han pogut escriure les vistes de secció al 3DM."
                    case "section-clip-write": message = "No s’han pogut escriure les propietats dels plans de retall al 3DM."
                    case "section-styles-detach", "section-styles-attach": message = "No s’han pogut conservar els estils de secció amb nom."
                    case "layout-export": message = "No s’han pogut exportar els plànols seleccionats."
                    case "layout-import": message = "No s’han pogut importar els plànols i els recursos que fan servir."
                    case "surface-seam": message = "El nucli no ha pogut moure la costura d’aquesta superfície."
                    case "divide-surface-creases": message = "El nucli no ha pogut dividir la superfície en cares vàlides."
                    case "rebuild-brep-edges": message = "No s’han pogut reconstruir les arestes dins de la tolerància indicada."
                    case "refresh-embedded-block": message = "No s’ha pogut substituir la còpia incrustada amb la geometria i els recursos del fitxer vinculat."
                    case "paste-named-section-objects": message = "No s’han pogut enganxar els objectes i els seus estils de secció."
                    case "layout-change-space": message = "La geometria seleccionada no admet el canvi d’espai amb aquest detall."
                    case "subd-pack-grid": message = "El SubD necessita una graella compatible i un atles predeterminat o buit."
                    case "subd-reflect-net": message = "El nucli ha rebutjat la costura o els atributs per cara del SubD."
                    case "subd-bevel-net": message = "El bisell de la xarxa no admet aquesta topologia, simetria o material per cara."
                    case "subd-corner-vertices": message = "El nucli no ha pogut marcar els extrems de la cadena com a cantonades."
                    default: message = nil
                    }
                    throw NSError(domain:"TracaGeometry",code:Int(process.terminationStatus),userInfo:message.map { [NSLocalizedDescriptionKey:$0] })
                }
                let data = try Data(contentsOf: output)
                if operation == "read-custom-meshes" {
                    guard let meshes=try JSONSerialization.jsonObject(with:data) as? [Any], meshes.count==parameter,
                          meshes.allSatisfy({ $0 is NSNull || $0 is [String:Any] }) else {
                        throw CocoaError(.fileReadCorruptFile)
                    }
                    DispatchQueue.main.async { replyHandler(meshes,nil) }
                    return
                }
                if (mappingEdit || operation == "purge-unused" || operation == "layout-write" || operation == "refresh-embedded-block" || operation == "rebuild-brep-edges") && data.isEmpty {
                    DispatchQueue.main.async { replyHandler("",nil) }
                    return
                }
                if mappingEdit || namedSections || editNamedStyle || operation == "remove-render-contents" || operation == "purge-unused" || operation == "layout-write" || operation == "section-views-write" || operation == "section-clip-write" || operation == "layout-export" || operation == "layout-import" || operation == "layout-change-space" || operation == "paste-named-section-objects" || operation == "refresh-embedded-block" || operation == "rebuild-brep-edges" {
                    guard data.starts(with:Data("3D Geometry File Format ".utf8)) else {throw CocoaError(.fileReadCorruptFile)}
                    DispatchQueue.main.async { replyHandler(data.base64EncodedString(),nil) }
                    return
                }
                if operation == "layout-signatures" {
                    guard let signatures=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                          signatures["pages"] is [String], signatures["details"] is [String:String]
                    else { throw CocoaError(.fileReadCorruptFile) }
                    DispatchQueue.main.async { replyHandler(signatures,nil) }
                    return
                }
                if listNamedStyles {
                    guard let output=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                          output["styles"] is [[String:Any]], output["links"] is [[Any]] else { throw CocoaError(.fileReadCorruptFile) }
                    DispatchQueue.main.async { replyHandler(output,nil) }
                    return
                }
                if operation == "layout-read" {
                    guard let layout=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                          layout["pages"] is [[String:Any]], layout["skipped"] is Int
                    else { throw CocoaError(.fileReadCorruptFile) }
                    DispatchQueue.main.async { replyHandler(layout,nil) }
                    return
                }
                if operation == "divide-surface-creases" && data.isEmpty {
                    DispatchQueue.main.async { replyHandler(NSNull(),nil) }
                    return
                }
                if operation == "brep-invalid-faces" {
                    guard let indices=try JSONSerialization.jsonObject(with:data) as? [Int] else {throw CocoaError(.fileReadCorruptFile)}
                    DispatchQueue.main.async { replyHandler(indices,nil) }
                    return
                }
                if operation == "hatch-read-lines" {
                    let rows = try JSONSerialization.jsonObject(with: data)
                    guard let lines = rows as? [[Double]] else { throw CocoaError(.fileReadCorruptFile) }
                    DispatchQueue.main.async { replyHandler(lines,nil) }
                    return
                }
                guard let lf = data.firstIndex(of:10), let header = String(data:data[..<lf],encoding:.ascii) else { throw NSError(domain:"TracaGeometry",code:8) }
                let info = header.split(separator:" ").compactMap { Int($0) }
                guard info.count == 2 && data.index(after: lf) < data.endIndex else { throw NSError(domain:"TracaGeometry",code:9) }
                let result: [String:Any] = ["version":10000,"archive3dm":info[0],"opennurbs":info[1],"data":data.suffix(from:data.index(after:lf)).base64EncodedString()]
                DispatchQueue.main.async { replyHandler(result,nil) }
            } catch {
                DispatchQueue.main.async { replyHandler(nil,"No s’ha pogut convertir la geometria amb el nucli OpenNURBS. " + error.localizedDescription) }
            }
        }
    }
}
// The page renderer accepts only the geometry and clip elements emitted by Traça.
// Every coordinate is parsed as a finite number and drawn with AppKit vector paths.
final class LayoutPrintView: NSView {
    let drawing: XMLElement
    let paperMM: NSSize
    override var isFlipped: Bool { true }
    init?(svg: String, width: Double, height: Double) {
        guard width.isFinite, height.isFinite, (20...10000).contains(width), (20...10000).contains(height),
              svg.utf8.count <= 24_000_000, !svg.contains("<!"), !svg.contains("<?"),
              let data=svg.data(using:.utf8), let doc=try? XMLDocument(data:data, options:.nodeLoadExternalEntitiesNever),
              let root=doc.rootElement(), root.name=="svg" else { return nil }
        let allowed: [String:Set<String>] = [
            "svg":["width","height","viewBox"], "title":[], "defs":[], "clipPath":["id"],
            "rect":["x","y","width","height","fill","stroke","stroke-width","data-pick"],
            "g":["data-detail","clip-path"], "polygon":["points","data-pick","fill","stroke","stroke-width"],
            "polyline":["points","fill","stroke","stroke-width"], "circle":["cx","cy","r","fill"]]
        var stack=[root],count=0
        while let node=stack.popLast() {
            guard let keys=allowed[node.name ?? ""], count<400_000 else { return nil }
            count += 1
            for attr in node.attributes ?? [] {
                guard let key=attr.name, keys.contains(key), let str=attr.stringValue else { return nil }
                if key=="clip-path", str.range(of:"^url\\(#detail-[0-9]+\\)$",options:.regularExpression)==nil { return nil }
                if ["fill","stroke"].contains(key),str.range(of:"^(#[0-9a-fA-F]{3,6}|transparent|none|white)$",options:.regularExpression)==nil { return nil }
            }
            stack.append(contentsOf:(node.children ?? []).compactMap{$0 as? XMLElement})
        }
        self.drawing=root; self.paperMM=NSSize(width:width,height:height)
        let units=72.0/25.4
        super.init(frame:NSRect(x:0,y:0,width:width*units,height:height*units))
    }
    required init?(coder:NSCoder) { nil }
    override func draw(_ dirtyRect:NSRect) {
        NSColor.white.setFill(); bounds.fill()
        NSGraphicsContext.saveGraphicsState()
        let scale=72.0/25.4; NSAffineTransform(transform:AffineTransform(scale:scale)).concat()
        func read(_ n:XMLElement,_ k:String)->String { n.attribute(forName:k)?.stringValue ?? "" }
        func number(_ s:String)->CGFloat? { guard let d=Double(s),d.isFinite,abs(d)<1e8 else{return nil};return d }
        func paint(_ text:String)->NSColor? {
            if text=="white" { return .white }
            guard text.hasPrefix("#") else { return nil };var hex=String(text.dropFirst())
            if hex.count==3 { hex=hex.map{String(repeating:String($0),count:2)}.joined() }
            guard hex.count==6,let c=Int(hex,radix:16) else{return nil}
            return NSColor(srgbRed:CGFloat((c>>16)&255)/255,green:CGFloat((c>>8)&255)/255,blue:CGFloat(c&255)/255,alpha:1)
        }
        func path(_ n:XMLElement)->NSBezierPath? {
            switch n.name {
            case "rect":
                guard let x=number(read(n,"x")),let y=number(read(n,"y")),let w=number(read(n,"width")),let h=number(read(n,"height")) else{return nil}
                return NSBezierPath(rect:NSRect(x:x,y:y,width:w,height:h))
            case "circle":
                guard let x=number(read(n,"cx")),let y=number(read(n,"cy")),let r=number(read(n,"r")) else{return nil}
                return NSBezierPath(ovalIn:NSRect(x:x-r,y:y-r,width:2*r,height:2*r))
            case "polyline","polygon":
                let p=NSBezierPath(); var started=false
                for pair in read(n,"points").split(separator:" "){
                    let xy=pair.split(separator:",");guard xy.count==2,let x=number(String(xy[0])),let y=number(String(xy[1])) else{return nil}
                    let point=NSPoint(x:x,y:y);if started{p.line(to:point)}else{p.move(to:point);started=true}
                }
                if n.name=="polygon"{p.close()};return p
            default:return nil
            }
        }
        var clips=[String:NSBezierPath]()
        func drawNode(_ n:XMLElement){
            if n.name=="clipPath",let child=n.children?.compactMap({$0 as? XMLElement}).first,let shape=path(child){
                clips["url(#"+read(n,"id")+")"]=shape;return
            }
            if n.name=="g" || n.name=="defs" || n.name=="svg" {
                NSGraphicsContext.saveGraphicsState();clips[read(n,"clip-path")]?.addClip()
                for child in n.children ?? [] { if let c=child as? XMLElement{drawNode(c)} }
                NSGraphicsContext.restoreGraphicsState();return
            }
            guard let shape=path(n) else{return}
            if let c=paint(read(n,"fill")){c.setFill();shape.fill()}
            if let c=paint(read(n,"stroke")){c.setStroke();shape.lineWidth=number(read(n,"stroke-width")) ?? 0.25;shape.stroke()}
        }
        drawNode(drawing); NSGraphicsContext.restoreGraphicsState()
    }
}
