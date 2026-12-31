import ExactAppModules
import Foundation
import SQLite3
import struct ExactModules.CallContext

final class TodoStoreModule: ExactModule {
  private enum Failure: Error { case database, endpoint, response }

  private func withStore<T>(_ location: WorkspaceDatabase.Location, _ write: Bool,
                            _ work: (OpaquePointer) throws -> T) throws -> T {
    var handle: OpaquePointer?
    let result = sqlite3_open_v2(location.path, &handle, WorkspaceDatabase.flags, nil)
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
    guard try query(db, "SELECT sql FROM sqlite_schema WHERE name = 'snapshots'", []) == WorkspaceDatabase.schema,
          try query(db, "SELECT count(*) FROM snapshots WHERE id IS NOT ? OR id IS NOT scope_key", [location.scope]) == "0"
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
    let location = try await require(args.epoch, args.key)
    return try withStore(location, false) { db in
      try query(db, "SELECT CASE WHEN id IS scope_key THEN body END FROM snapshots WHERE id = ?", [args.key]) ?? ""
    }
  }

  func commit(context: CallContext, args: LocalTodoStore_CommitArgs) async throws -> Bool {
    let location = try await require(args.epoch, args.key)
    return try withStore(location, true) { db in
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
    guard await account.checked(args.epoch) != nil else { throw Failure.endpoint }
    let fields = ["id": UUID().uuidString.lowercased(), "date": ISO8601DateFormatter().string(from: Date())]
    return String(decoding: try JSONEncoder().encode(fields), as: UTF8.self)
  }


  let account = TodoAccount()
  override func destroy() { account.destroy() }
}