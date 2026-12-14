import Foundation

// Compile with mac/Usage.swift. No network or real user profile.
@main
struct UsageTests {
    static func main() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let file = directory.appendingPathComponent("test.json")
        defer { try? FileManager.default.removeItem(at: directory) }
        var events = [[String: String]]()
        var finish: ((Bool) -> Void)?
        var cancelled = false
        func client(_ version: String) -> Usage {
            Usage(file: file, version: version) { request, completion in
                precondition(request.httpMethod == "POST")
                precondition(request.url?.absoluteString == "https://gnosi-growth-dashboard.gnosi-ismigar-growth.workers.dev/api/usage/tracacad")
                events.append(try! JSONDecoder().decode([String: String].self, from: request.httpBody!))
                finish = completion
                return { cancelled = true }
            }
        }
        let first = client("2.160.3")
        first.report()
        precondition(events.isEmpty && !FileManager.default.fileExists(atPath: file.path))
        try first.setEnabled(true)
        first.report()
        precondition(events.count == 1)
        let id = events[0]["id"]!
        precondition(events[0] == ["id": id, "kind": "start", "platform": "macos", "version": "2.160.3"])
        finish!(true)
        client("2.160.3").report()
        precondition(events.count == 1)
        let updated = client("2.160.4")
        updated.report()
        finish!(true)
        let tomorrow = Date().addingTimeInterval(86400)
        updated.checkActivity(focused: true, idle: 300, now: tomorrow)
        updated.checkActivity(focused: false, idle: 1, now: tomorrow)
        precondition(events.count == 2)
        updated.checkActivity(focused: true, idle: 1, now: tomorrow)
        precondition(events.map { $0["kind"] } == ["start", "update", "active"])
        precondition(events.allSatisfy { $0["id"] == id })
        try updated.setEnabled(false)
        finish!(true)
        precondition(cancelled && !FileManager.default.fileExists(atPath: file.path))
        try updated.setEnabled(true)
        precondition(events.last?["id"] != id)
        let oldCompletion = finish!
        let second = client("2.160.4")
        try second.setEnabled(false)
        oldCompletion(true)
        updated.report(now: tomorrow)
        precondition(!FileManager.default.fileExists(atPath: file.path) && events.count == 4)
        try updated.setEnabled(true)
        let staleCompletion = finish!
        try second.setEnabled(false)
        try second.setEnabled(true)
        let newID = events.last!["id"]
        staleCompletion(true)
        finish!(true)
        updated.report(now: tomorrow)
        precondition(events.count == 7 && events.last!["id"] == newID)
        print("PASS native usage lifecycle")
    }
}
