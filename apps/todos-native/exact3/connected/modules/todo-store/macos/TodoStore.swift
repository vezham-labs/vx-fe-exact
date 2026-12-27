import ExactAppModules
import Foundation
import SQLite3
import struct ExactModules.CallContext

// vx-bot/NOTE: The lab supplies a migrated copy. Never create a database over a missing or stale path.
final class TodoStoreModule: ExactModule {
  private enum Failure: Error { case database, endpoint, response }

  private func withStore<T>(_ work: (OpaquePointer) throws -> T) throws -> T {
    guard let path = ProcessInfo.processInfo.environment["VX_TODO_DATABASE"],
          path.hasPrefix("/") else { throw Failure.database }
    var handle: OpaquePointer?
    let result = sqlite3_open_v2(path, &handle, SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOFOLLOW, nil)
    defer { sqlite3_close(handle) }
    guard result == SQLITE_OK, let db = handle else { throw Failure.database }
    sqlite3_busy_timeout(db, 3000)
    guard try query(db, "PRAGMA user_version", []) == "2",
          try query(db, "PRAGMA application_id", []) == "1448621107" else { throw Failure.database }
    return try work(db)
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
      return String(cString: value)
    default: throw Failure.database
    }
  }

  func lookup(context: CallContext, args: LocalTodoStore_LookupArgs) async throws -> String {
    try withStore { db in
      try query(db, "SELECT body FROM snapshots WHERE id = ?", [args.key]) ?? ""
    }
  }

  func commit(context: CallContext, args: LocalTodoStore_CommitArgs) async throws -> Bool {
    try withStore { db in
      if args.previous.isEmpty {
        _ = try query(db, "INSERT INTO snapshots(id,body) VALUES(?,?) ON CONFLICT(id) DO NOTHING", [args.key, args.next])
      } else {
        _ = try query(db, "UPDATE snapshots SET body = ? WHERE id = ? AND body = ?", [args.next, args.key, args.previous])
      }
      return sqlite3_changes(db) == 1
    }
  }

  func stamp(context: CallContext, args: LocalTodoStore_StampArgs) async throws -> String {
    let fields = ["id": UUID().uuidString.lowercased(), "date": ISO8601DateFormatter().string(from: Date())]
    return String(decoding: try JSONEncoder().encode(fields), as: UTF8.self)
  }

  private final class LocalOnly: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
      completionHandler(nil)
    }
  }

  func exchange(context: CallContext, args: LocalTodoStore_ExchangeArgs) async throws -> String {
    let write = !args.body.isEmpty
    guard let text = ProcessInfo.processInfo.environment["VX_TODO_PORT"], let port = UInt16(text), port > 1023,
          write ? args.path == "/api/mutations" : args.path.wholeMatch(of: #/\/api\/changes\?after=[0-9]+/#) != nil,
          let url = URL(string: "http://127.0.0.1:\(port)" + args.path) else { throw Failure.endpoint }
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    let session = URLSession(configuration: config, delegate: LocalOnly(), delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    var request = URLRequest(url: url, timeoutInterval: 8)
    if write {
      request.httpMethod = "POST"
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = Data(args.body.utf8)
    }
    let (bytes, reply) = try await session.data(for: request)
    guard let http = reply as? HTTPURLResponse, let body = String(data: bytes, encoding: .utf8) else { throw Failure.response }
    let result = try JSONSerialization.data(withJSONObject: ["status": http.statusCode, "text": body])
    return String(decoding: result, as: UTF8.self)
  }
}
