import ExactAppModules
import Foundation
import SQLite3
import struct ExactModules.CallContext

// vx-bot/NOTE: The lab supplies a migrated copy. Never create a database over a missing or stale path.
final class TodoStoreModule: ExactModule {
  private enum Failure: Error { case database, endpoint, response }

  private func withStore<T>(_ write: Bool, _ work: (OpaquePointer) throws -> T) throws -> T {
    guard let path = ProcessInfo.processInfo.environment["VX_TODO_DATABASE"],
          path.hasPrefix("/") else { throw Failure.database }
    var handle: OpaquePointer?
    let result = sqlite3_open_v2(path, &handle, SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOFOLLOW, nil)
    defer { sqlite3_close(handle) }
    guard result == SQLITE_OK, let db = handle else { throw Failure.database }
    sqlite3_busy_timeout(db, 3000)
    // vx-bot/NOTE: Check and use the same SQLite snapshot. A valid marker alone cannot identify a migrated store.
    _ = try query(db, "PRAGMA trusted_schema=OFF", [])
    _ = try query(db, write ? "BEGIN IMMEDIATE" : "BEGIN", [])
    defer { if sqlite3_get_autocommit(db) == 0 { _ = try? query(db, "ROLLBACK", []) } }
    guard try query(db, "PRAGMA user_version", []) == "2",
          try query(db, "PRAGMA application_id", []) == "1448621107",
          try query(db, "PRAGMA encoding", []) == "UTF-8",
          try query(db, "SELECT count(*) FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'", []) == "1",
          try query(db, "SELECT strict FROM pragma_table_list WHERE schema='main' AND name='snapshots' AND type='table'", []) == "1",
          try query(db, """
            SELECT group_concat(signature, ',') FROM (
              SELECT name || ':' || type || ':' || pk || ':' || hidden || ':' || "notnull" AS signature
              FROM pragma_table_xinfo('snapshots') ORDER BY cid
            )
            """, []) == "id:TEXT:1:0:1,body:TEXT:0:0:1,scope_key:TEXT:0:2:0"
    else { throw Failure.database }
    let output = try work(db)
    _ = try query(db, "COMMIT", [])
    return output
  }

  private func query(_ db: OpaquePointer, _ sql: String, _ values: [String]) throws -> String? {
    var statement: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &statement, nil) == SQLITE_OK else { throw Failure.database }
    defer { sqlite3_finalize(statement) }
    for (index, value) in values.enumerated() {
      let result = sqlite3_bind_text(statement, Int32(index + 1), value, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))
      guard result == SQLITE_OK else { throw Failure.database }
    }
    switch sqlite3_step(statement) {
    case SQLITE_DONE: return nil
    case SQLITE_ROW:
      guard let value = sqlite3_column_text(statement, 0) else { throw Failure.database }
      let bytes = UnsafeBufferPointer(start: value, count: Int(sqlite3_column_bytes(statement, 0)))
      guard !bytes.isEmpty, !bytes.contains(0), let text = String(bytes: bytes, encoding: .utf8)
      else { throw Failure.database }
      return text
    default: throw Failure.database
    }
  }

  func lookup(context: CallContext, args: LocalTodoStore_LookupArgs) async throws -> String {
    try require(args.epoch, args.key)
    return try withStore(false) { db in
      try query(db, "SELECT CASE WHEN id IS scope_key THEN body END FROM snapshots WHERE id = ?", [args.key]) ?? ""
    }
  }

  func commit(context: CallContext, args: LocalTodoStore_CommitArgs) async throws -> Bool {
    try require(args.epoch, args.key)
    return try withStore(true) { db in
      if args.previous.isEmpty {
        _ = try query(db, "INSERT INTO snapshots(id,body) VALUES(?,?) ON CONFLICT(id) DO NOTHING", [args.key, args.next])
      } else {
        _ = try query(db, "UPDATE snapshots SET body = ? WHERE id = ? AND body = ?", [args.next, args.key, args.previous])
      }
      guard sqlite3_changes(db) == 1 else { return false }
      guard try query(db, "SELECT 1 FROM snapshots WHERE id = ? AND id IS scope_key AND body = ?", [args.key, args.next]) == "1"
      else { throw Failure.database }
      return true
    }
  }

  func stamp(context: CallContext, args: LocalTodoStore_StampArgs) async throws -> String {
    guard current()?.epoch == args.epoch else { throw Failure.endpoint }
    let fields = ["id": UUID().uuidString.lowercased(), "date": ISO8601DateFormatter().string(from: Date())]
    return String(decoding: try JSONEncoder().encode(fields), as: UTF8.self)
  }

  private final class LocalOnly: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
      completionHandler(nil)
    }
  }

  private struct Lease {
    let account: String
    let workspace: String
    let epoch: String
    let ticket: String
    let until: Int64
  }
  private struct Grant: Decodable {
    let accountId: String
    let workspaceId: String
    let ticket: String
    let ttlMs: Int64
  }
  private let route = "/__vx/todos/session"
  private var lease: Lease?
  private var now: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
  private var demo: Bool { ProcessInfo.processInfo.environment["VX_TODO_REFERENCE"] == "1" }

  private func current() -> Lease? {
    if demo {
      return Lease(account: "tester", workspace: "disposable", epoch: "demo", ticket: "", until: 0)
    }
    if let active = lease, active.until > now { return active }
    lease = nil
    return nil
  }

  private func require(_ epoch: String, _ key: String) throws {
    guard let active = current(), active.epoch == epoch,
          key == "[\"\(active.account)\",\"\(active.workspace)\"]" else { throw Failure.endpoint }
  }

  func profile(context: CallContext, args: LocalTodoStore_ProfileArgs) async throws -> String {
    guard let active = current() else { return "null" }
    let data = try JSONSerialization.data(withJSONObject: [
      "accountId": active.account, "workspaceId": active.workspace, "epoch": active.epoch,
      "lifetime": demo ? 0 : max(1, active.until - now)
    ])
    return String(decoding: data, as: UTF8.self)
  }

  func enter(context: CallContext, args: LocalTodoStore_EnterArgs) async throws -> String {
    guard current() == nil, ["alice/north","alice/south","bob/north"].contains(args.account + "/" + args.workspace)
      else { throw Failure.endpoint }
    let issued = now
    let payload = try JSONEncoder().encode(["accountId": args.account, "workspaceId": args.workspace])
    let (status, data) = try await send(route, String(decoding: payload, as: UTF8.self), "")
    guard status == 200 else { throw Failure.response }
    let grant = try JSONDecoder().decode(Grant.self, from: data)
    guard grant.accountId == args.account, grant.workspaceId == args.workspace,
          grant.ticket.wholeMatch(of: #/[0-9a-f]{64}/#) != nil,
          (1...900000).contains(grant.ttlMs), issued + grant.ttlMs > now, current() == nil
      else { throw Failure.response }
    let epoch = UUID().uuidString.lowercased()
    lease = Lease(account: args.account, workspace: args.workspace, epoch: epoch,
                  ticket: grant.ticket, until: issued + grant.ttlMs)
    return epoch
  }

  func leave(context: CallContext, args: LocalTodoStore_LeaveArgs) async throws -> Bool {
    guard let active = lease, active.epoch == args.epoch else { return false }
    lease = nil
    return (try? await send(route + "/end", "{}", active.ticket).0) == 204
  }

  private func send(_ path: String, _ body: String, _ ticket: String) async throws -> (Int, Data) {
    guard let text = ProcessInfo.processInfo.environment["VX_TODO_PORT"], let port = UInt16(text), port > 1023,
          let url = URL(string: "http://127.0.0.1:\(port)" + path) else { throw Failure.endpoint }
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    let session = URLSession(configuration: config, delegate: LocalOnly(), delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    var request = URLRequest(url: url, timeoutInterval: 8)
    request.setValue("todos", forHTTPHeaderField: "x-vx-lab")
    if !ticket.isEmpty { request.setValue("Bearer " + ticket, forHTTPHeaderField: "Authorization") }
    if !body.isEmpty {
      request.httpMethod = "POST"
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = Data(body.utf8)
    }
    let (bytes, reply) = try await session.data(for: request)
    guard let http = reply as? HTTPURLResponse else { throw Failure.response }
    return (http.statusCode, bytes)
  }

  func exchange(context: CallContext, args: LocalTodoStore_ExchangeArgs) async throws -> String {
    guard let active = current(), active.epoch == args.epoch else { throw Failure.endpoint }
    let base = demo ? "/api" : "/api/v1/workspaces/" + active.workspace
    guard args.path.hasPrefix(base) else { throw Failure.endpoint }
    let suffix = args.path.dropFirst(base.count)
    guard args.body.isEmpty ? suffix.wholeMatch(of: #/\/changes\?after=[0-9]+/#) != nil : suffix == "/mutations"
      else { throw Failure.endpoint }
    let (status, bytes) = try await send(args.path, args.body, active.ticket)
    guard current()?.epoch == active.epoch, let body = String(data: bytes, encoding: .utf8)
      else { throw Failure.response }
    let result = try JSONSerialization.data(withJSONObject: ["status": status, "text": body])
    return String(decoding: result, as: UTF8.self)
  }
}
