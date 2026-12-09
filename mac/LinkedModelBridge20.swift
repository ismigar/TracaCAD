import Cocoa
import WebKit

final class LinkedModelBridge20: NSObject, WKScriptMessageHandlerWithReply {
    private let resources: URL
    let files = LinkedModelFiles20()
    init(resources: URL) { self.resources=resources }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.standardizedFileURL==resources.appendingPathComponent("index.html").standardizedFileURL,
              let input=message.body as? [String:Any],let token=input["container"] as? String,UUID(uuidString:token) != nil
        else {replyHandler(nil,"Referència de bloc invàlida.");return}
        DispatchQueue.global(qos:.userInitiated).async {
            do {
                let source:LinkedModelFiles20.Source?
                if input["root"] as? Bool == true { source=try self.files.readRoot(token) }
                else {
                    guard let absolute=input["absolute"] as? String,let relative=input["relative"] as? String
                    else {DispatchQueue.main.async{replyHandler(nil,"Referència de bloc invàlida.")};return}
                    source=try self.files.read(container:token,absolute:absolute,relative:relative)
                }
                let result=source.map{["token":$0.token,"name":$0.name,"bytes":$0.data.base64EncodedString()]}
                DispatchQueue.main.async {replyHandler(result,nil)}
            } catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
        }
    }
}
