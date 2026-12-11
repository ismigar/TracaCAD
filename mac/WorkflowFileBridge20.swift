import AppKit
import WebKit

private enum WorkflowRecovery20 {
    static var offered=false
    static var adopted:[UUID:UUID]=[:]
}
extension EditorApp {
    func applyWorkflowFolder20(_ panel: NSSavePanel) {
        if let url=WorkflowFileStore20.workingFolder() { panel.directoryURL=url }
    }
    func clearWorkflowRecovery20() {
        let store=WorkflowFileStore20()
        do {
            try store.clearAutosave(session:workflowSession20)
            if let previous=WorkflowRecovery20.adopted.removeValue(forKey:workflowSession20) {try store.clearAutosave(session:previous)}
        } catch {showError(error.localizedDescription)}
    }
    func workflowFile20(_ body:[String:Any]) {
        guard let operation=body["operation"] as? String else { return }
        if operation=="revert" {
            guard !fileBusy else { showError("Espera que s’acabi l’operació de fitxer.");return }
            guard let saved=currentFile else { showError("Aquest document encara no s’ha desat.");return }
            startOpen(saved)
            return
        }
        if operation=="workingFolder" {
            guard !fileBusy else { return }
            let picker=NSOpenPanel()
            picker.title="Carpeta de treball"
            picker.canChooseFiles=false
            picker.canChooseDirectories=true
            picker.canCreateDirectories=true
            applyWorkflowFolder20(picker)
            fileBusy=true
            picker.beginSheetModal(for:window){[weak self] response in
                self?.fileBusy=false
                guard response == .OK, let url=picker.url else { return }
                do { try WorkflowFileStore20.setWorkingFolder(url);self?.call("notify",["Carpeta de treball · "+url.path]) }
                catch { self?.showError(error.localizedDescription) }
            }
            return
        }
        guard let encoded=body["bytes"] as? String,
              let data=Data(base64Encoded:encoded), !data.isEmpty else {showError("Falten les dades 3DM de la còpia.");return}
        let name=(body["name"] as? String).map{URL(fileURLWithPath:$0).lastPathComponent} ?? "Sense títol.3dm"
        let store=WorkflowFileStore20()
        func saveCopy(_ base:URL) {
            do {
                let saved=try store.incremental(data,beside:base)
                call("notify",["Còpia incremental desada a "+saved.path])
            } catch {showError(error.localizedDescription)}
        }
        if operation=="autosave" {
            do {
                let saved=try store.autosave(data,session:workflowSession20,name:name)
                call("notify",["Còpia de recuperació desada a "+saved.path])
            } catch {showError(error.localizedDescription)}
        } else if operation=="incremental" {
            if let original=currentFile {saveCopy(original);return}
            let picker=NSOpenPanel()
            picker.title="Carpeta per a la còpia incremental"
            picker.canChooseFiles=false
            picker.canChooseDirectories=true
            picker.canCreateDirectories=true
            applyWorkflowFolder20(picker)
            picker.beginSheetModal(for:window){ reply in
                if reply == .OK, let folder=picker.url {saveCopy(folder.appendingPathComponent(name))}
            }
        } else {showError("Tipus de còpia 3DM desconegut.")}
    }
    func offerWorkflowRecovery20() {
        guard !WorkflowRecovery20.offered else {return}
        WorkflowRecovery20.offered=true
        let store=WorkflowFileStore20()
        do {
            let files=try store.recoveries()
            func offer(_ i:Int) {
                guard i<files.count else {return}
                let url=files[i]
                let alert=NSAlert()
                alert.messageText="Vols recuperar «"+url.lastPathComponent+"»?"
                alert.informativeText="Traca CAD va desar una còpia abans que es tanqués la sessió."
                alert.addButton(withTitle:"Recupera en una finestra nova")
                alert.addButton(withTitle:"Conserva-la per més endavant")
                alert.addButton(withTitle:"Descarta la còpia")
                alert.beginSheetModal(for:window){[weak self] reply in
                    guard let self else {return}
                    do {
                        if let id=UUID(uuidString:url.deletingLastPathComponent().lastPathComponent) {
                            if reply == .alertFirstButtonReturn {
                                let data=try Data(contentsOf:url)
                                self.newWindow{other in
                                    other.web.callAsyncJavaScript("return await window.traca.openIndependentCopy(data,name)",arguments:["data":data.base64EncodedString(),"name":url.lastPathComponent],in:nil,in:.page){ result in
                                        switch result {
                                        case .success(let value):
                                            if value as? Bool == true {WorkflowRecovery20.adopted[other.workflowSession20]=id}
                                        case .failure(let error): other.showError(error.localizedDescription)
                                        }
                                    }
                                }
                            } else if reply == .alertThirdButtonReturn {try store.clearAutosave(session:id)}
                        }
                    } catch {self.showError(error.localizedDescription)}
                    offer(i+1)
                }
            }
            offer(0)
        } catch {showError(error.localizedDescription)}
    }
}

/// Runs a single embedded-block operation in the bundled OpenNURBS helper.
final class WorkflowModel20Handler: NSObject, WKScriptMessageHandlerWithReply {
    let resources: URL
    init(resources:URL){ self.resources=resources }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.standardizedFileURL==resources.appendingPathComponent("index.html").standardizedFileURL,
              let body=message.body as? [String:Any], let base=body["bytes"] as? String, base.utf8.count<=180_000_000,
              let bytes=Data(base64Encoded:base), (32...128*1024*1024).contains(bytes.count),
              let def=body["definition"] as? String, let defined=UUID(uuidString:def),
              let ids=body["members"] as? [String], (1...150000).contains(ids.count),
              let lo=body["min"] as? [Double],let hi=body["max"] as? [Double],lo.count==3,hi.count==3,
              zip(lo,hi).allSatisfy({ $0.0.isFinite && $0.1.isFinite && $0.0 <= $0.1 })
        else { replyHandler(nil,"Paràmetres de bloc invàlids.");return }
        let members=ids.compactMap(UUID.init(uuidString:))
        guard members.count==ids.count,Set(members).count==members.count else { replyHandler(nil,"Identificadors de bloc invàlids.");return }
        let replace=body["replace"] as? Bool == true
        let replacements=(body["replacementIds"] as? [String] ?? []).compactMap(UUID.init(uuidString:))
        let extracted=(body["extracted"] as? [[String]] ?? []).map { $0.compactMap(UUID.init(uuidString:)) }
        guard !replace || (members.count==replacements.count && extracted.count<=150000 &&
                           extracted.allSatisfy{$0.count==2} && Set(replacements+extracted.map{$0[1]}).count==members.count+extracted.count) else {
            replyHandler(nil,"Identificadors de substitució invàlids.");return
        }
        let helper=resources.deletingLastPathComponent().appendingPathComponent("Helpers/TracaGeometry")
        let operation=replace ? "block-replace-20" : "block-add-20"
        DispatchQueue.global(qos:.userInitiated).async {
            do {
                let fm=FileManager.default,dir=fm.temporaryDirectory.appendingPathComponent("traca-bloc-"+UUID().uuidString)
                try fm.createDirectory(at:dir,withIntermediateDirectories:false)
                defer { try? fm.removeItem(at:dir) }
                let input=dir.appendingPathComponent("entrada"), output=dir.appendingPathComponent("sortida")
                try bytes.write(to:input)
                let handle=try FileHandle(forWritingTo:input)
                do {
                    try handle.seekToEnd()
                    var extras=Data()
                    func appendUUID(_ id:UUID) { var uuid=id.uuid;withUnsafeBytes(of:&uuid){ extras.append(contentsOf:$0) } }
                    appendUUID(defined)
                    for d in lo+hi { var bits=d.bitPattern.littleEndian;withUnsafeBytes(of:&bits){extras.append(contentsOf:$0)} }
                    for (index,id) in members.enumerated() {
                        appendUUID(id)
                        if replace { appendUUID(replacements[index]) }
                    }
                    if replace {
                        for pair in extracted { appendUUID(pair[0]); appendUUID(pair[1]) }
                    }
                    try handle.write(contentsOf:extras);try handle.close()
                } catch { try? handle.close();throw error }
                try Data().write(to:output)
                let src=try FileHandle(forReadingFrom:input), dst=try FileHandle(forWritingTo:output)
                defer {try? src.close();try? dst.close()}
                let process=Process();process.executableURL=helper
                process.arguments=[operation,String(bytes.count),String(ids.count)] + (replace ? [String(extracted.count)] : [])
                process.standardInput=src;process.standardOutput=dst;process.standardError=FileHandle.nullDevice
                try process.run();process.waitUntilExit()
                guard process.terminationStatus==0 else { throw CocoaError(.fileWriteUnknown) }
                let result=try Data(contentsOf:output)
                guard result.starts(with:Data("3D Geometry File Format ".utf8)) else { throw CocoaError(.fileReadCorruptFile) }
                DispatchQueue.main.async { replyHandler(result.base64EncodedString(),nil) }
            } catch { DispatchQueue.main.async { replyHandler(nil,"No s’ha pogut actualitzar la definició. "+error.localizedDescription) } }
        }
    }
}
