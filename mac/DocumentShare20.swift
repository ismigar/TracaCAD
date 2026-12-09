import AppKit
import UniformTypeIdentifiers
import WebKit

/// AppKit requests a file representation after the user chooses a sharing service.
@MainActor
extension EditorApp {
    func shareProvider20() -> NSItemProvider {
        let provider=NSItemProvider()
        provider.suggestedName=currentFile?.lastPathComponent ?? "Sense títol.3dm"
        let type=UTType(filenameExtension:"3dm") ?? .data
        provider.registerFileRepresentation(forTypeIdentifier:type.identifier, fileOptions:[], visibility:.all) { [weak self] complete in
            Task { @MainActor in
                guard let editor=self, editor.ready else {
                    complete(nil,false,CocoaError(.fileReadUnknown))
                    return
                }
                do {
                    let value=try await editor.web.callAsyncJavaScript("return await traca.copyDocumentBytes()", arguments:[:], in:nil, contentWorld:.page)
                    guard let text=value as? String, let bytes=Data(base64Encoded:text) else { throw CocoaError(.fileReadCorruptFile) }
                    let fm=FileManager.default
                    let folder=fm.temporaryDirectory.appendingPathComponent("traca-share-"+UUID().uuidString,isDirectory:true)
                    try fm.createDirectory(at:folder,withIntermediateDirectories:true)
                    defer { try? fm.removeItem(at:folder) }
                    let name=editor.currentFile?.lastPathComponent ?? "Sense títol.3dm"
                    let file=folder.appendingPathComponent(name)
                    try bytes.write(to:file,options:.atomic)
                    complete(file,false,nil)
                } catch { complete(nil,false,error) }
            }
            return nil
        }
        return provider
    }

    func makeShareItem20(_ title:String) -> NSMenuItem {
        let provider=shareProvider20()
        documentShareProvider20=provider
        let picker=NSSharingServicePicker(items:[provider])
        documentSharePicker20=picker
        let item=picker.standardShareMenuItem
        item.title=title
        return item
    }
}
