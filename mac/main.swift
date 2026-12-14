import AppKit
import WebKit

private struct SmokeFailure: LocalizedError {
    let detail: String
    var errorDescription: String? { detail }
}

@MainActor
private func verifyNative(_ editor: EditorApp, _ source: URL, _ destination: URL) async throws {
    editor.startOpen(source)
    let web = editor.web!
    func js(_ body:String, _ args:[String:Any]=[:]) async throws -> Any? {
        try await withCheckedThrowingContinuation { (reply:CheckedContinuation<Any?,Error>) in
            web.callAsyncJavaScript(body,arguments:args,in:nil,in:.page) { result in
                switch result {
                case .success(let value): reply.resume(returning:value)
                case .failure(let issue): reply.resume(throwing:issue)
                }
            }
        }
    }
    let name = source.lastPathComponent
    var ok = false
    for _ in 0..<120 {
        let condition = try? await js(
            "return traca.state().name===name && traca.state().items.length===4 && !!document.querySelector('#command')",
            ["name":name])
        if condition as? Bool == true && editor.currentFile == source && !editor.fileBusy { ok = true; break }
        try await Task.sleep(nanoseconds:100_000_000)
    }
    guard ok, editor.currentFile == source, !editor.dirty else {throw SmokeFailure(detail:"Rhino v8 3DM no s’ha obert pel flux natiu.")}
    guard NSApp.mainMenu?.item(withTitle:"Fitxer")?.submenu?.item(withTitle:"Obre…")?.target as? EditorApp === editor else {
        throw SmokeFailure(detail:"El menú propi de fitxers no està connectat.")
    }
    guard NSApp.mainMenu?.item(withTitle:"Finestra")?.submenu?.item(withTitle:"Barres estàndard")?.target as? EditorApp === editor else {
        throw SmokeFailure(detail:"Falta l’opció de la cinta superior al menú Finestra.")
    }
    let rail=try await js("""
        const tools=document.querySelector('#tools'), inspector=document.querySelector('main > aside');
        const buttons=tools.querySelectorAll('button[data-cmd]');
        const viewport=document.querySelector('#workspace').getBoundingClientRect();
        const onLeft=tools.getBoundingClientRect().right<=viewport.left+1 && inspector.getBoundingClientRect().left>=viewport.right-1;
        return buttons.length===40 && buttons[0].dataset.cmd==='CancelAndDeselect' && buttons[10].dataset.cmd==='EditPtOn' && buttons[17].dataset.cmd==='QuadRemesh' && onLeft
            && !document.querySelector('[data-sidebar-picker]')
            && document.querySelector('.ribbon').getBoundingClientRect().height>0
            && document.querySelectorAll('#tool-tabs [role=tab]:not([hidden])').length===15
            && !!document.querySelector('#ribbon-actions [data-cmd=Save]');
        """)
    guard rail as? Bool == true else {throw SmokeFailure(detail:"La barra Principal única no és a l’esquerra.")}
    let report=try await js("""
        const archive = {archive3dm:80, opennurbs:0, data:await traca.copyDocumentBytes()};
        const report = await webkit.messageHandlers.geometryKernel.postMessage({operation:'layout-read',geometry:archive});
        const fonts = await webkit.messageHandlers.geometryKernel.postMessage({operation:'text-object-outlines',text:'Traça',font:'Helvetica',height:5,align:'left'});
        return Array.isArray(report.pages) && fonts.outlines.length>0;
        """)
    guard report as? Bool == true else {throw SmokeFailure(detail:"Els ponts natius de plànols i lletra no han respost correctament.")}
    let value=try await js("return await traca.copyDocumentBytes()")
    guard let base=value as? String,let contents=Data(base64Encoded:base),
        contents.count>32, contents.starts(with:Data("3D Geometry File Format ".utf8)),
        String(decoding:contents[24..<32],as:UTF8.self).trimmingCharacters(in:.whitespaces)=="80" else {
        throw SmokeFailure(detail:"La còpia desada no és un 3DM v8.")
    }
    try contents.write(to:destination, options:.withoutOverwriting)
    print("PASS file workflow, four objects, own AppKit menu, native OpenNURBS layout bridge, CoreText and v8 output")
}

let app=NSApplication.shared
let args=Array(CommandLine.arguments.dropFirst())
let resources=Bundle.main.resourceURL!
if args.first=="--verify-native" {
    guard args.count==3 else { fputs("Ús: TracaCAD --verify-native ENTRADA.3dm SORTIDA.3dm\n",stderr); exit(2) }
    let source=URL(fileURLWithPath:args[1]).standardizedFileURL, destination=URL(fileURLWithPath:args[2]).standardizedFileURL
    let suite="local.tracacad.distribution.candidate.test-"+UUID().uuidString
    let prefs=UserDefaults(suiteName:suite)!
    let editor=EditorApp(resources:resources,extensionPreferences:prefs,websiteDataStore:.nonPersistent(),
        modelPasteboard:NSPasteboard.withUniqueName(),showWindow:false)
    app.setActivationPolicy(.prohibited)
    app.delegate=editor
    editor.loadFailed={ error in fputs("FAIL \(error)\n",stderr);exit(1) }
    editor.didBecomeReady={
        editor.didBecomeReady=nil
        Task {
            do { try await verifyNative(editor,source,destination); prefs.removePersistentDomain(forName:suite); exit(0) }
            catch {
                let info=(error as NSError).userInfo["WKJavaScriptExceptionMessage"].map { " · \($0)" } ?? ""
                prefs.removePersistentDomain(forName:suite)
                fputs("FAIL \(error.localizedDescription)\(info)\n",stderr);exit(1)
            }
        }
    }
    DispatchQueue.global().asyncAfter(deadline:.now()+70){ fputs("FAIL Temps d’espera de la prova nativa\n",stderr);exit(1) }
    app.run()
} else {
    Usage.install()
    let delegate=EditorApp(resources:resources)
    app.setActivationPolicy(.regular)
    app.delegate=delegate
    app.run()
}
