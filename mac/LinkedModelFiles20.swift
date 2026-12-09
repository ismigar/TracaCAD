import Foundation

/// File access for 3DM linked definitions. A token is issued for a document chosen by the caller
/// or for a successfully resolved 3DM. Web content cannot supply a parent directory as a token.
final class LinkedModelFiles20 {
    struct Source {
        let token: String
        let name: String
        let data: Data
    }
    private let fm = FileManager.default
    private var urls: [String:URL] = [:]
    private var tokens: [URL:String] = [:]
    private var roots: [String:URL] = [:]
    private let lock = NSLock()
    let limit: Int
    init(maxBytes: Int = 128 * 1024 * 1024) { self.limit = maxBytes }

    private func canonical(_ url: URL) -> URL { url.standardizedFileURL.resolvingSymlinksInPath() }
    private func remember(_ url: URL, root: URL) -> String {
        if let token=tokens[url],roots[token]==root { return token }
        let token=UUID().uuidString
        urls[token]=url
        tokens[url]=token
        roots[token]=root
        return token
    }
    func open(_ url: URL) -> String {
        lock.lock(); defer {lock.unlock()}
        let real=canonical(url)
        return remember(real,root:real)
    }
    func release(_ token: String) {
        lock.lock(); defer {lock.unlock()}
        guard let parent=roots[token],urls[token]==parent else { return }
        let obsolete=roots.filter{$0.value==parent}.map(\.key)
        for t in obsolete {
            if let url=urls.removeValue(forKey:t),tokens[url]==t {tokens.removeValue(forKey:url)}
            roots.removeValue(forKey:t)
        }
    }
    func readRoot(_ token: String) throws -> Source? {
        lock.lock()
        let url=urls[token], root=roots[token]
        lock.unlock()
        guard let url, url==root else { throw CocoaError(.fileNoSuchFile) }
        return try read(container:token,absolute:url.path,relative:"")
    }
    func sourceFolder(_ token: String) -> URL? {
        lock.lock(); defer {lock.unlock()}
        return urls[token]?.deletingLastPathComponent()
    }
    func read(container: String, absolute: String, relative: String) throws -> Source? {
        lock.lock()
        guard let parent=urls[container],let root=roots[container] else {lock.unlock();throw CocoaError(.fileNoSuchFile)}
        lock.unlock()
        let folder=parent.deletingLastPathComponent(),rootFolder=root.deletingLastPathComponent()
        var candidates=[URL]()
        func clean(_ s: String) -> String? {
            guard !s.isEmpty,s.utf8.count<=4096,!s.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)}) else {return nil}
            let path=s.replacingOccurrences(of:"\\",with:"/")
            return !path.contains("://") && !path.hasPrefix("//") ? path : nil
        }
        let full=clean(absolute),rel=clean(relative)
        if let full, full.hasPrefix("/") { candidates.append(URL(fileURLWithPath:full)) }
        if let rel, !rel.hasPrefix("/"), !rel.contains(":") { candidates.append(folder.appendingPathComponent(rel)) }
        if let full,!full.hasPrefix("/"),!full.contains(":"){ candidates.append(folder.appendingPathComponent(full)) }
        if let name=(rel ?? full).map({($0 as NSString).lastPathComponent}),!name.isEmpty {
            candidates += [folder.appendingPathComponent(name),rootFolder.appendingPathComponent(name)]
        }
        var checked=Set<URL>()
        for path in candidates {
            let url=canonical(path)
            guard checked.insert(url).inserted, fm.fileExists(atPath:url.path) else {continue}
            guard url.pathExtension.lowercased()=="3dm" else {
                throw NSError(domain:"TraçaCAD.Blocs",code:1,userInfo:[NSLocalizedDescriptionKey:"El format del fitxer enllaçat encara no es pot llegir: "+url.lastPathComponent])
            }
            let info=try url.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey])
            guard info.isRegularFile==true,let size=info.fileSize,(32...limit).contains(size) else { throw CocoaError(.fileReadTooLarge) }
            let handle=try FileHandle(forReadingFrom:url)
            defer { try? handle.close() }
            let head=try handle.read(upToCount:32) ?? Data()
            guard head.starts(with:Data("3D Geometry File Format ".utf8)) else {throw CocoaError(.fileReadCorruptFile)}
            try handle.seek(toOffset:0)
            var data=Data()
            data.reserveCapacity(size)
            while let chunk=try handle.read(upToCount:min(1_048_576,limit-data.count+1)),!chunk.isEmpty {
                data.append(chunk)
                guard data.count<=limit else {throw CocoaError(.fileReadTooLarge)}
            }
            guard data.count==size else {throw CocoaError(.fileReadCorruptFile)}
            lock.lock();defer{lock.unlock()}
            guard urls[container]==parent else {throw CocoaError(.userCancelled)}
            guard urls.count<512 || tokens[url] != nil else {throw CocoaError(.fileReadTooLarge)}
            return Source(token:remember(url,root:root),name:url.lastPathComponent,data:data)
        }
        return nil
    }
}

struct WorksessionArchive: Decodable {
    struct LayerStyle: Decodable {
        let id: String
        let visible: Bool?
        let locked: Bool?
        let color: String?

        var bridge: [String: Any] {
            var value: [String: Any] = ["id": id]
            value["visible"] = visible
            value["locked"] = locked
            value["color"] = color
            return value
        }
    }
    struct Model: Decodable {
        let full: String
        let relative: String
        let visible: Bool
        let locked: Bool
        let color: String?
        let layers: [LayerStyle]

        func resolve(beside session: URL) -> URL? {
            let folder = session.deletingLastPathComponent()
            let fullPath = full.replacingOccurrences(of: "\\", with: "/")
            let relativePath = relative.replacingOccurrences(of: "\\", with: "/")
            var candidates: [URL] = []
            if !relativePath.isEmpty, !relativePath.hasPrefix("/"), !relativePath.contains(":") {
                candidates.append(folder.appendingPathComponent(relativePath))
            }
            if fullPath.hasPrefix("/"), !fullPath.hasPrefix("//") {
                candidates.append(URL(fileURLWithPath: fullPath))
            }
            return candidates.lazy.map { $0.standardizedFileURL.resolvingSymlinksInPath() }.first {
                $0.pathExtension.lowercased() == "3dm" &&
                    (try? $0.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true
            }
        }
    }
    let active: Int
    let models: [Model]
}

struct WorksessionFileCodec {
    struct LayerEdit: Decodable {
        let id: UUID
        let visible: Bool?
        let locked: Bool?
        let color: String?
        let baseVisible: Bool
        let baseLocked: Bool
        let baseColor: String
    }
    struct ReferenceEdit: Decodable {
        let token: String
        let visible: Bool
        let locked: Bool?
        let color: String?
        let layers: [LayerEdit]
    }
    struct ModelRecord {
        let index: Int?
        let full: String
        let relative: String
        let visible: Bool
        let locked: Bool?
        let color: String?
        let layers: [LayerEdit]

        init(_ url: URL, beside session: URL, index: Int? = nil, visible: Bool = true, locked: Bool? = nil,
             color: String? = nil, layers: [LayerEdit] = []) {
            let target = url.standardizedFileURL.pathComponents
            let folder = session.deletingLastPathComponent().standardizedFileURL.resolvingSymlinksInPath().pathComponents
            let shared = zip(target, folder).prefix(while: { $0.0 == $0.1 }).count
            self.init(full: url.path, relative: (Array(repeating: "..", count: folder.count - shared) +
                target.dropFirst(shared)).joined(separator: "/"), index: index, visible: visible, locked: locked,
                color: color, layers: layers)
        }

        init(full: String, relative: String, index: Int?, visible: Bool, locked: Bool? = nil,
             color: String? = nil, layers: [LayerEdit] = []) {
            self.full = full
            self.relative = relative
            self.index = index
            self.visible = visible
            self.locked = locked
            self.color = color
            self.layers = layers
        }
    }
    let helper: URL
    private let maximumSize = 16 * 1024 * 1024

    func read(_ url: URL) throws -> (WorksessionArchive, Data) {
        let bytes = try boundedRead(url, limit: maximumSize)
        return try withScratch { scratch in
            let input = scratch.appendingPathComponent("input.rws")
            let output = scratch.appendingPathComponent("output.json")
            try bytes.write(to: input)
            FileManager.default.createFile(atPath: output.path, contents: nil)
            let handle = try FileHandle(forWritingTo: output)
            defer { try? handle.close() }
            try run(["read", input.path], output: handle)
            let session = try JSONDecoder().decode(WorksessionArchive.self, from: boundedRead(output, limit: maximumSize))
            guard session.models.indices.contains(session.active) else { throw CocoaError(.fileReadCorruptFile) }
            return (session, bytes)
        }
    }

    func write(_ records: [ModelRecord], baseline: Data?, to url: URL) throws -> Data {
        var manifest = Data()
        func number(_ number: Int) {
            var value = UInt32(number).littleEndian
            withUnsafeBytes(of: &value) { manifest.append(contentsOf: $0) }
        }
        func path(_ path: String) throws {
            guard path.utf8.count <= 16384, !path.utf8.contains(0) else { throw CocoaError(.fileWriteInvalidFileName) }
            number(path.utf8.count)
            manifest.append(contentsOf: path.utf8)
        }
        func rgb(_ value: String) throws -> [UInt8] {
            guard value.count == 7, value.hasPrefix("#"), let color = UInt32(value.dropFirst(), radix: 16) else {
                throw CocoaError(.fileWriteUnknown)
            }
            return [UInt8(truncatingIfNeeded: color >> 16), UInt8(truncatingIfNeeded: color >> 8), UInt8(truncatingIfNeeded: color)]
        }
        func style(visible: Bool?, locked: Bool?, color: String?) throws {
            let flags: UInt8 = (visible == nil ? 0 : 1) | (locked == nil ? 0 : 2) | (color == nil ? 0 : 4)
            manifest.append(contentsOf: [flags, visible == true ? 1 : 0, locked == true ? 1 : 0])
            manifest.append(contentsOf: try color.map(rgb) ?? [0, 0, 0])
        }
        guard (1...129).contains(records.count) else { throw CocoaError(.fileWriteUnknown) }
        number(records.count)
        for record in records {
            guard record.layers.count <= 16384 else { throw CocoaError(.fileWriteUnknown) }
            number((record.index ?? -1) + 1)
            try path(record.full)
            try path(record.relative)
            try style(visible: record.visible, locked: record.locked, color: record.color)
            number(record.layers.count)
            for layer in record.layers {
                manifest.append(contentsOf: layer.id.uuidString.utf8)
                manifest.append(contentsOf: [layer.baseVisible ? 1 : 0, layer.baseLocked ? 1 : 0])
                manifest.append(contentsOf: try rgb(layer.baseColor))
                try style(visible: layer.visible, locked: layer.locked, color: layer.color)
            }
            guard manifest.count <= maximumSize else { throw CocoaError(.fileWriteUnknown) }
        }
        return try withScratch { scratch in
            let input = scratch.appendingPathComponent("input.bin")
            let output = scratch.appendingPathComponent("output.rws")
            let original = scratch.appendingPathComponent("original.rws")
            try manifest.write(to: input)
            try baseline?.write(to: original)
            try run(["write", input.path, output.path, baseline == nil ? "-" : original.path])
            let data = try boundedRead(output, limit: maximumSize)
            try data.write(to: url, options: .atomic)
            return data
        }
    }

    private func boundedRead(_ url: URL, limit: Int) throws -> Data {
        let info = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard info.isRegularFile == true, let size = info.fileSize, (1...limit).contains(size) else {
            throw CocoaError(.fileReadTooLarge)
        }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        guard let data = try handle.read(upToCount: limit + 1), data.count == size else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return data
    }

    private func withScratch<T>(_ body: (URL) throws -> T) throws -> T {
        let manager = FileManager.default
        let dir = manager.temporaryDirectory.appendingPathComponent("traca-rws-" + UUID().uuidString)
        try manager.createDirectory(at: dir, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? manager.removeItem(at: dir) }
        return try body(dir)
    }

    private func run(_ arguments: [String], output: FileHandle = .nullDevice) throws {
        let process = Process()
        process.executableURL = helper
        process.arguments = arguments
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        try process.run()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else {
            let operation = arguments.first == "read" ? "llegir" : "desar"
            throw NSError(domain: "TraçaCAD.Worksession", code: Int(process.terminationStatus),
                userInfo: [NSLocalizedDescriptionKey: "No s’ha pogut \(operation) la sessió RWS."])
        }
    }
}
