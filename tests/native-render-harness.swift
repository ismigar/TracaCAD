import AppKit
import ImageIO
import WebKit

private struct RenderVerificationError: LocalizedError {
    let detail: String
    var errorDescription: String? { detail }
}

@MainActor private final class RenderVerificationEditor: EditorApp {
    var output: URL!
    var chosePNG = false
    var renderCamera: [String: Any]?
    override func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if let body = message.body as? [String: Any], body["action"] as? String == "render",
           let scene = body["scene"] as? String, scene.utf8.count < 100_000 {
            let data = Data(scene.utf8)
            renderCamera = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["camera"] as? [String: Any]
            try? data.write(to: output.deletingPathExtension().appendingPathExtension("scene.json"))
        }
        super.userContentController(controller, didReceive: message)
    }


    override func chooseExportURL(name: String, suffix: String, completion: @escaping (URL?) -> Void) {
        // Only the destination chooser is replaced. The real WebKit message and AppKit export write run.
        guard suffix == "png", name.lowercased().hasSuffix(".png"), !chosePNG else { completion(nil); return }
        chosePNG = true
        completion(output)
    }
}

@MainActor private func verify(_ editor: RenderVerificationEditor, isolatedHome: URL, perspective: Bool) async throws {
    let external = try systemBlender()
    let expected = isolatedHome.appendingPathComponent("Applications/Blender.app/Contents/MacOS/Blender")
    guard external.resolvingSymlinksInPath().path == expected.resolvingSymlinksInPath().path else { throw RenderVerificationError(detail: "Blender discovery left the isolated home: \(external.path)") }
    let blenderBundle = editor.resources.deletingLastPathComponent().appendingPathComponent("Helpers/Blender.app")
    guard !FileManager.default.fileExists(atPath: blenderBundle.path) else {
        throw RenderVerificationError(detail: "The test bundle unexpectedly ships Blender.")
    }
    let web = editor.web!
    func js(_ body: String) async throws -> Any? {
        try await withCheckedThrowingContinuation { (reply: CheckedContinuation<Any?, Error>) in
            web.callAsyncJavaScript(body, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .success(let value): reply.resume(returning: value)
                case .failure(let issue): reply.resume(throwing: issue)
                }
            }
        }
    }

    _ = try await js("traca.command('Box 0,0,0 12,12,0 8'); return true")
    let count = try await js("return traca.state().items.length") as? Int
    guard count == 1 else { throw RenderVerificationError(detail: "Expected exactly one synthetic object.") }
    let material = try await js("""
        traca.selectById(traca.state().items.map(item => item.id))
        traca.command('RenderMaterial')
        const form = document.querySelector('dialog[open] .render-form')
        const finish = [...(form?.querySelectorAll('select')??[])].find(el => [...el.options].some(o => o.value==='Or polit'))
        if (!finish) return false
        finish.value = 'Or polit'
        finish.dispatchEvent(new Event('change'))
        form.querySelector('button.primary').click()
        return true
        """) as? Bool
    guard material == true else { throw RenderVerificationError(detail: "Unable to apply the synthetic gold material.") }
    if !perspective {
        _ = try await js("document.querySelector('[data-view=Top] .vtitle').click(); return true")
    }
    _ = try await js("traca.command('ZoomExtents'); return true")
    try await Task.sleep(nanoseconds: 300_000_000)
    if let view = try await js("""
        return JSON.stringify({ view: traca.state().view, meshes: traca.state().faces,
          size: Array.from(document.querySelectorAll('.viewport'), el => [el.dataset.view, el.clientWidth, el.clientHeight]) })
        """) as? String { print("View: \(view)") }

    guard let item = NSApp.mainMenu?.item(withTitle: "Vista")?.submenu?.item(withTitle: "Renderitza amb Cycles…"),
          let action = item.action, item.target as? EditorApp === editor,
          NSApp.sendAction(action, to: item.target, from: item) else {
        throw RenderVerificationError(detail: "The AppKit View → Cycles menu item did not dispatch.")
    }

    for _ in 0..<80 {
        if try await js("return !!document.querySelector('#render-start')") as? Bool == true { break }
        try await Task.sleep(nanoseconds: 100_000_000)
    }
    let start = try await js("""
        const panel = document.querySelector('.render-panel'), button = document.querySelector('#render-start')
        if (!panel || !button || !panel.closest('dialog')?.open || button.textContent.trim() !== 'Renderitza') return false
        document.querySelector('#render-width').value = '96'
        document.querySelector('#render-height').value = '64'
        document.querySelector('#render-samples').value = '8'
        document.querySelector('#render-ground').checked = false
        document.querySelector('#render-transparent').checked = true
        button.click()
        return panel.querySelector('[role=status]').textContent.includes('Cycles')
        """) as? Bool
    guard start == true else { throw RenderVerificationError(detail: "The WebKit native-render panel did not start Cycles.") }

    var preview: Data?
    var state = "sense estat"
    for _ in 0..<2400 {
        let reply = try await js("""
          const panel = document.querySelector('.render-panel'), image = panel?.querySelector('img')
          const save = document.querySelector('#render-save')
          return {
            state: panel?.querySelector('[role=status]')?.textContent ?? '',
            running: document.querySelector('#render-start')?.disabled ? 'yes' : 'no',
            png: (save && !save.hidden && image?.complete && image.naturalWidth===96 && image.naturalHeight===64)
              ? image.src.split(',')[1] : ''
          }
          """) as? [String: String]
        state = reply?["state"] ?? state
        if let png = reply?["png"], !png.isEmpty, let data = Data(base64Encoded: png) {
            preview = data
            break
        }
        if reply?["running"] == "no" { throw RenderVerificationError(detail: "Cycles stopped without a PNG: \(state)") }
        try await Task.sleep(nanoseconds: 100_000_000)
    }
    guard let preview, state.hasPrefix("Render acabat") else {
        throw RenderVerificationError(detail: "No native Cycles preview: \(state)")
    }
    guard let camera = editor.renderCamera, camera["perspective"] as? Bool == perspective,
          let eye = camera["eye"] as? [Double], let target = camera["target"] as? [Double],
          target == [6, 6, 4], eye.count == 3, zip(eye, target).map({ pow($0.0 - $0.1, 2) }).reduce(0, +) > 400,
          perspective ? eye[0] > target[0] && eye[1] < target[1] && eye[2] > target[2]
                      : eye[0] == target[0] && eye[1] == target[1] && eye[2] > target[2]
    else { throw RenderVerificationError(detail: "The active camera or projection was not preserved: \(String(describing: editor.renderCamera))") }
    _ = try await js("document.querySelector('#render-save').click(); return true")
    for _ in 0..<100 {
        if FileManager.default.fileExists(atPath: editor.output.path) { break }
        try await Task.sleep(nanoseconds: 50_000_000)
    }
    let bytes = try Data(contentsOf: editor.output)
    guard editor.chosePNG, bytes == preview, bytes.starts(with: Data([137,80,78,71,13,10,26,10])),
          let source = CGImageSourceCreateWithData(bytes as CFData, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil), image.width == 96, image.height == 64,
          let context = CGContext(data: nil, width: 96, height: 64, bitsPerComponent: 8, bytesPerRow: 96 * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { throw RenderVerificationError(detail: "The native save did not preserve the Cycles PNG or its dimensions.") }
    context.draw(image, in: CGRect(x: 0, y: 0, width: 96, height: 64))
    guard let pixels = context.data else { throw RenderVerificationError(detail: "No PNG pixels.") }
    let distinct = Set(UnsafeBufferPointer(start: pixels.assumingMemoryBound(to: UInt32.self), count: 96 * 64)).count
    guard distinct > 20 else { throw RenderVerificationError(detail: "The PNG looks blank (\(distinct) unique pixels).") }
    print("PASS AppKit Vista → Renderitza amb Cycles… → WKWebView → external Blender → native PNG export")
    print("PASS dimensions=96×64 colors=\(distinct) bytes=\(bytes.count) \(state)")
    print("Blender: \(external.resolvingSymlinksInPath().path)")
    print("PNG: \(editor.output.path)")
}

@main private struct NativeRenderHarness {
    @MainActor static func main() {
        let args = Array(CommandLine.arguments.dropFirst())
        guard args.count == 3, ["Perspective","Top"].contains(args[2]), let resources = Bundle.main.resourceURL else { fputs("Usage: TracaCAD OUTPUT.png ISOLATED_HOME Perspective|Top\n", stderr); exit(2) }
        let output = URL(fileURLWithPath: args[0]).standardizedFileURL, home = URL(fileURLWithPath: args[1]).standardizedFileURL
        guard FileManager.default.homeDirectoryForCurrentUser.path == home.path,
              !FileManager.default.fileExists(atPath: output.path) else {
            fputs("Expected process-scoped home and a fresh output file.\n", stderr); exit(2)
        }
        let app = NSApplication.shared
        let suite = "local.tracacad.native-render-verification." + UUID().uuidString
        let prefs = UserDefaults(suiteName: suite)!
        let editor = RenderVerificationEditor(resources: resources, extensionPreferences: prefs,
            websiteDataStore: .nonPersistent(), modelPasteboard: NSPasteboard.withUniqueName(), showWindow: false)
        editor.output = output
        app.setActivationPolicy(.prohibited)
        app.delegate = editor
        editor.loadFailed = { error in fputs("FAIL \(error)\n", stderr); exit(1) }
        editor.didBecomeReady = {
            editor.didBecomeReady = nil
            Task {
                do {
                    try await verify(editor, isolatedHome: home, perspective: args[2] == "Perspective")
                    prefs.removePersistentDomain(forName: suite)
                    exit(0)
                } catch {
                    prefs.removePersistentDomain(forName: suite)
                    fputs("FAIL \(error)\n", stderr)
                    exit(1)
                }
            }
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + 300) {
            fputs("FAIL Native render timeout\n", stderr); exit(1)
        }
        app.run()
    }
}
