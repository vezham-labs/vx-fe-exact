import ExactAppModules
import Foundation
import SQLite3
import struct ExactModules.CallContext

final class NotebookModule: ExactModule {
  private enum Failure: Error { case storage, schema }

  private func location() throws -> String {
    if let path = ProcessInfo.processInfo.environment["VX_NOTES_DATABASE"] {
      guard path.hasPrefix("/") else { throw Failure.storage }
      return path
    }
    let fs = FileManager.default
    let support = try fs.url(for: .applicationSupportDirectory, in: .userDomainMask,
                             appropriateFor: nil, create: true)
    let folder = support.appendingPathComponent("app.vezham.notes.exact3", isDirectory: true)
    try fs.createDirectory(at: folder, withIntermediateDirectories: true,
                           attributes: [.posixPermissions: 0o700])
    return folder.appendingPathComponent("notes.db").path
  }

  private func exec(_ db: OpaquePointer, _ sql: String) throws {
    guard sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK else { throw Failure.storage }
  }

  private func query(_ db: OpaquePointer, _ sql: String, _ value: String? = nil) throws -> String? {
    var statement: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &statement, nil) == SQLITE_OK else { throw Failure.storage }
    defer { sqlite3_finalize(statement) }
    if let text = value {
      let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
      guard sqlite3_bind_text(statement, 1, text, -1, transient) == SQLITE_OK else { throw Failure.storage }
    }
    switch sqlite3_step(statement) {
    case SQLITE_DONE: return nil
    case SQLITE_ROW:
      guard let bytes = sqlite3_column_text(statement, 0) else { throw Failure.storage }
      let count = Int(sqlite3_column_bytes(statement, 0))
      guard let text = String(bytes: UnsafeBufferPointer(start: bytes, count: count), encoding: .utf8) else {
        throw Failure.storage
      }
      return text
    default: throw Failure.storage
    }
  }

  private func access<T>(_ write: Bool, _ run: (OpaquePointer, String, Bool) throws -> T) throws -> T {
    var connection: OpaquePointer?
    let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_NOFOLLOW
    let code = sqlite3_open_v2(try location(), &connection, flags, nil)
    defer { sqlite3_close(connection) }
    guard code == SQLITE_OK, let db = connection else { throw Failure.storage }
    sqlite3_busy_timeout(db, 3000)
    try exec(db, "PRAGMA trusted_schema=OFF")
    try exec(db, write ? "BEGIN IMMEDIATE" : "BEGIN")
    defer { if sqlite3_get_autocommit(db) == 0 { try? exec(db,"ROLLBACK") } }
    let version = try query(db,"PRAGMA user_version")
    guard version == "0" || version == "1", try query(db,"PRAGMA application_id") == "0" else {
      throw Failure.schema
    }
    let tables = try query(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name")
    var current = ""
    if let name = tables {
      guard name == "notebook" else { throw Failure.schema }
      // vx-bot/NOTE: Both the original key and a virtual revision are required for an older client to update only id and body.
      let columns = try query(db, """
        SELECT group_concat(signature, ',') FROM (
          SELECT name || ':' || type || ':' || pk || ':' || hidden || ':' || "notnull" AS signature
          FROM pragma_table_xinfo('notebook') ORDER BY cid
        )
        """)
      let legacy = "id:INTEGER:1:0:0,body:TEXT:0:0:1"
      guard columns == (version == "0" ? legacy : legacy + ",revision:INTEGER:0:2:0"),
            try query(db,"SELECT count(*) FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*'") == "1",
            try query(db,"SELECT count(*) FROM notebook WHERE id != 1 OR typeof(body) != 'text' OR length(body) = 0") == "0"
      else { throw Failure.schema }
      if version == "1" {
        guard try query(db, "SELECT count(*) FROM notebook WHERE revision IS NOT json_extract(body, '$.revision')") == "0"
        else { throw Failure.schema }
      }
      current = try query(db,"SELECT body FROM notebook WHERE id=1") ?? ""
    } else if version != "0" {
      throw Failure.schema
    }
    let result = try run(db, current, version == "0")
    try exec(db,"COMMIT")
    return result
  }

  func readBook(context: CallContext, args: LocalNotebook_ReadBookArgs) async throws -> String {
    try access(false) { _, current, _ in current }
  }

  func writeBook(context: CallContext, args: LocalNotebook_WriteBookArgs) async throws -> Bool {
    try access(true) { db, current, legacy in
      guard current.utf8.elementsEqual(args.previous.utf8) else { return false }
      // vx-bot/NOTE: The first validated edit upgrades a disposable v0 copy. The old client can still update id and body.
      if legacy {
        try exec(db, """
          CREATE TABLE IF NOT EXISTS notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
          ALTER TABLE notebook ADD COLUMN revision INTEGER
            GENERATED ALWAYS AS (json_extract(body, '$.revision')) VIRTUAL
            CHECK (id = 1 AND json_type(body, '$.revision') IS 'integer'
              AND revision BETWEEN 0 AND 9007199254740991
              AND json_type(body, '$.items') IS 'array'
              AND (json_type(body, '$.schemaVersion') IS NULL
                OR (json_type(body, '$.schemaVersion') IS 'integer'
                  AND json_extract(body, '$.schemaVersion') = 1)));
          PRAGMA user_version = 1;
          """)
      }
      _ = try query(db, "INSERT INTO notebook(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body", args.next)
      guard sqlite3_changes(db) == 1,
            try query(db, "SELECT count(*) FROM notebook WHERE id = 1 AND body = ? AND revision IS json_extract(body, '$.revision')", args.next) == "1"
      else { throw Failure.storage }
      return true
    }
  }
}
