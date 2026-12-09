import Foundation

/// Numbered model copies and per-document crash recovery. A normal save never
/// changes its destination or saved revision as a side effect of either copy.
struct WorkflowFileStore20 {
    let directory: URL
    init(directory: URL? = nil) {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        self.directory = directory ?? support.appendingPathComponent("Traça CAD Candidate/Autodesats", isDirectory:true)
    }
    private static let workingKey="traca.workingFolder20"
    static func workingFolder(defaults: UserDefaults = .standard) -> URL? {
        guard let path=defaults.string(forKey:workingKey) else { return nil }
        let url=URL(fileURLWithPath:path,isDirectory:true)
        return (try? url.resourceValues(forKeys:[.isDirectoryKey]).isDirectory) == true ? url : nil
    }
    static func setWorkingFolder(_ url: URL, defaults: UserDefaults = .standard) throws {
        guard url.isFileURL, (try url.resourceValues(forKeys:[.isDirectoryKey]).isDirectory) == true else {
            throw CocoaError(.fileReadUnknown)
        }
        defaults.set(url.standardizedFileURL.path,forKey:workingKey)
    }
    static func incremented(_ digits: String) -> String {
        var n = Array(digits.utf8), i = n.count
        while i > 0 {
            i -= 1
            if n[i] < 57 { n[i] += 1; break }
            n[i] = 48
            if i == 0 { n.insert(49, at:0) }
        }
        if n.isEmpty { n = [49] }
        return String(repeating:"0", count:max(0,3-n.count)) + String(decoding:n,as:UTF8.self)
    }
    func incremental(_ data:Data, beside modelURL:URL) throws -> URL {
        let fm=FileManager.default, parent=modelURL.deletingLastPathComponent()
        let stem=modelURL.deletingPathExtension().lastPathComponent
        var name=stem, number=""
        if let space=stem.lastIndex(of:" ") {
            let digits=String(stem[stem.index(after:space)...])
            if !digits.isEmpty && digits.utf8.allSatisfy({48...57 ~= $0}) {
                name=String(stem[..<space]);number=digits
            }
        }
        let temp = parent.appendingPathComponent(".traca-" + UUID().uuidString)
        try data.write(to:temp,options:.withoutOverwriting)
        defer { try? fm.removeItem(at:temp) }
        while true {
            number=Self.incremented(number)
            let candidate=parent.appendingPathComponent(name + " " + number + ".3dm")
            do {
                // linkItem publishes the complete file and never replaces a competing save.
                try fm.linkItem(at:temp,to:candidate)
                return candidate
            } catch let e as NSError {
                let underlying=e.userInfo[NSUnderlyingErrorKey] as? NSError
                if e.code==NSFileWriteFileExistsError || underlying?.domain==NSPOSIXErrorDomain && underlying?.code==Int(EEXIST) {continue}
                throw e
            }
        }
    }
    func autosave(_ data:Data, session:UUID, name:String) throws -> URL {
        let folder=directory.appendingPathComponent(session.uuidString,isDirectory:true)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
        let safe=URL(fileURLWithPath:name).lastPathComponent
        let leaf=(safe as NSString).deletingPathExtension
        let url=folder.appendingPathComponent((leaf.isEmpty ? "Sense títol" : leaf) + ".3dm")
        try data.write(to:url,options:.atomic)
        for old in try FileManager.default.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil) where old.standardizedFileURL.path != url.standardizedFileURL.path && old.pathExtension.lowercased()=="3dm" {
            try FileManager.default.removeItem(at:old)
        }
        return url
    }
    func clearAutosave(session:UUID) throws {
        let url=directory.appendingPathComponent(session.uuidString,isDirectory:true)
        if FileManager.default.fileExists(atPath:url.path) {try FileManager.default.removeItem(at:url)}
    }
    func recoveries() throws -> [URL] {
        let fm=FileManager.default
        guard fm.fileExists(atPath:directory.path) else {return []}
        return try fm.contentsOfDirectory(at:directory,includingPropertiesForKeys:nil,options:.skipsHiddenFiles).filter { UUID(uuidString:$0.lastPathComponent) != nil }.flatMap { folder in
            try fm.contentsOfDirectory(at:folder,includingPropertiesForKeys:[.isRegularFileKey],options:.skipsHiddenFiles)
                .filter { $0.pathExtension.lowercased()=="3dm" && (try? $0.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true }
        }.sorted { $0.path < $1.path }
    }
}
