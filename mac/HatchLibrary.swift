import AppKit
import WebKit

final class HatchLibraryHandler: NSObject, WKScriptMessageHandlerWithReply {
    private let documentURL: URL
    init(resources: URL) { documentURL=resources.appendingPathComponent("index.html").standardizedFileURL }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.standardizedFileURL==documentURL else {
            replyHandler(nil,"La biblioteca només està disponible al document.");return
        }
        DispatchQueue.global(qos:.userInitiated).async {
            let fm=FileManager.default
            let folders=[fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Traça CAD Candidate/Patrons")]
            var files=[[String:String]](),seen=Set<URL>(),size=0
            for dir in folders where seen.insert(dir.resolvingSymlinksInPath().standardizedFileURL).inserted {
                let entries=(try? fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:[.isRegularFileKey,.fileSizeKey],
                                                         options:[.skipsHiddenFiles])) ?? []
                for url in entries.sorted(by:{$0.lastPathComponent<$1.lastPathComponent}) where url.pathExtension.lowercased()=="pat" {
                    guard let info=try? url.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey]),info.isRegularFile==true,
                          let bytes=info.fileSize,bytes<=4*1024*1024,size+bytes<=32*1024*1024,
                          let data=try? Data(contentsOf:url,options:.mappedIfSafe) else {continue}
                    files.append(["name":url.lastPathComponent,"bytes":data.base64EncodedString()]);size+=data.count
                }
            }
            DispatchQueue.main.async {replyHandler(files,nil)}
        }
    }
}
