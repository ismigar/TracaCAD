import AppKit

private final class UsageTransport: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        return URLSession(configuration: config, delegate: self, delegateQueue: .main)
    }()

    func send(_ request: URLRequest, completion: @escaping (Bool) -> Void) -> () -> Void {
        let task = session.dataTask(with: request) { _, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            completion(error == nil && (200..<300).contains(status))
        }
        task.resume()
        return { task.cancel() }
    }
}

// One consent per local profile, shared across all windows. Only the normal
// packaged launch in main.swift installs this controller, never verification.
final class Usage: NSObject {
    private struct State: Codable {
        let enabled: Bool
        let id: UUID
        var version: String?
        var day: Int?
    }
    private struct Labels: Decodable {
        let title, enable, disable, cancel, detail, error: String
    }
    private let file: URL
    private let version: String
    private var labels: Labels?
    private let items = NSHashTable<NSMenuItem>.weakObjects()
    private var cancel: (() -> Void)?
    private var lastAttempt: Date?
    private var pending: UUID?
    private let send: (URLRequest, @escaping (Bool) -> Void) -> () -> Void
    static private(set) var shared: Usage?

    init(file: URL, version: String, send: @escaping (URLRequest, @escaping (Bool) -> Void) -> () -> Void) {
        self.file = file
        self.version = version
        self.send = send
    }

    // Atomic replacements change the file inode. Lock a stable sibling while
    // checking consent, starting the request or committing an acknowledgement.
    private func locked(_ body: () throws -> Void) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        let fd = open(file.path + ".lock", O_RDWR | O_CREAT | O_NOFOLLOW | O_CLOEXEC, 0o600)
        guard fd >= 0 else { throw POSIXError(.EACCES) }
        defer { close(fd) }
        guard flock(fd, LOCK_EX) == 0 else { throw POSIXError(.EIO) }
        defer { flock(fd, LOCK_UN) }
        try body()
    }

    private var state: State? {
        if let data = try? Data(contentsOf: file),
           let saved = try? JSONDecoder().decode(State.self, from: data),
           saved.enabled && saved.id.uuid.6 >> 4 == 4 && saved.id.uuid.8 >> 6 == 2 {
            return saved
        }
        return nil
    }

    static func install() {
        let bundle = Bundle.main
        guard bundle.bundleURL.pathExtension == "app",
              let identifier = bundle.bundleIdentifier,
              let version = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first,
              let strings = bundle.url(forResource: "usage", withExtension: "json"),
              let data = try? Data(contentsOf: strings),
              let all = try? JSONDecoder().decode([String: Labels].self, from: data),
              let labels = all[Locale.preferredLanguages.first.map { String($0.prefix(2)) } ?? "en"] ?? all["en"]
        else { return }
        let usage = Usage(file: root.appendingPathComponent(identifier).appendingPathComponent("usage-v1.json"),
                          version: version, send: UsageTransport().send)
        usage.labels = labels
        shared = usage
        Timer.scheduledTimer(withTimeInterval: 3600, repeats: true) { _ in
            guard shared?.state != nil, NSApp.isActive, NSApp.keyWindow != nil else { return }
            let idle = [CGEventType.mouseMoved, .leftMouseDown, .rightMouseDown, .keyDown, .scrollWheel,
                        .leftMouseDragged, .rightMouseDragged].map {
                CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: $0)
            }.min() ?? .infinity
            shared?.checkActivity(focused: true, idle: idle)
        }
    }

    private func save(_ value: State) throws {
        try JSONEncoder().encode(value).write(to: file, options: .atomic)
    }

    func checkActivity(focused: Bool, idle: TimeInterval, now: Date = Date()) {
        if focused && (0..<300).contains(idle) { report(now: now) }
    }

    func report(now: Date = Date()) {
        refreshItems()
        guard state != nil else { return }
        try? locked { beginReport(now: now) }
    }

    private func beginReport(now: Date) {
        let day = Int(now.timeIntervalSince1970 / 86400)
        guard var saved = state, pending == nil, saved.day != day || saved.version != version else { return }
        if let attempt = lastAttempt, (0..<60).contains(now.timeIntervalSince(attempt)) { return }
        lastAttempt = now
        let kind = saved.version == nil ? "start" : saved.version == version ? "active" : "update"
        let url = URL(string: "https://gnosi-growth-dashboard.gnosi-ismigar-growth.workers.dev/api/usage/tracacad")!
        var request = URLRequest(url: url, timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("TracaCAD", forHTTPHeaderField: "User-Agent")
        request.httpBody = try? JSONEncoder().encode(["id": saved.id.uuidString.lowercased(),
                                                     "version": version, "platform": "macos", "kind": kind])
        let token = UUID()
        pending = token
        cancel = send(request) { [weak self] success in
            guard let self, self.pending == token else { return }
            self.pending = nil
            self.cancel = nil
            if success {
                saved.day = day
                saved.version = self.version
                try? self.locked {
                    guard self.state?.id == saved.id else { return }
                    try self.save(saved)
                }
            }
        }
    }

    func setEnabled(_ enabled: Bool) throws {
        lastAttempt = nil
        pending = nil
        cancel?()
        cancel = nil
        try locked {
            if enabled {
                if state == nil { try save(State(enabled: true, id: UUID())) }
            } else if FileManager.default.fileExists(atPath: file.path) {
                try FileManager.default.removeItem(at: file)
            }
        }
        if enabled { report() }
        refreshItems()
    }

    private func refreshItems() {
        let checked = state != nil
        for item in items.allObjects { item.state = checked ? .on : .off }
    }

    func addItem(to menu: NSMenu) {
        guard let labels else { return }
        let item = menu.addItem(withTitle: labels.title, action: #selector(choose), keyEquivalent: "")
        item.target = self
        item.state = state == nil ? .off : .on
        items.add(item)
    }

    @objc private func choose() {
        guard let labels else { return }
        let alert = NSAlert()
        alert.messageText = labels.title
        alert.informativeText = labels.detail
        alert.addButton(withTitle: labels.cancel)
        let enable = state == nil
        alert.addButton(withTitle: enable ? labels.enable : labels.disable)
        guard alert.runModal() == .alertSecondButtonReturn else { return }
        do {
            try setEnabled(enable)
        } catch {
            let failure = NSAlert()
            failure.messageText = labels.error
            failure.runModal()
        }
    }
}
