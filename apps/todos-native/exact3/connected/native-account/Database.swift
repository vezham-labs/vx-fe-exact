import CryptoKit
import Darwin
import Foundation
import SQLite3

// vx-bot/NOTE: Only the standalone host resolves Application Support. Store names reveal no
// account identifiers. Host settings and the authorized workspace jointly select a store.
actor WorkspaceDatabase {
  struct Location: Sendable {
    let path: String
    let scope: String
  }

  private let app: String
  private let name: String
  private let scope: String

  init(app: String, issuer: String, origin: String, client: String, account: String, workspace: String) {
    self.app = app
    scope = "[\"\(account)\",\"\(workspace)\"]"
    let partition = [issuer, origin, client, account, workspace].joined(separator: "\n")
    name = SHA256.hash(data: Data(partition.utf8)).map { String(format: "%02x", $0) }.joined()
  }

  static var flags: Int32 {
    #if os(iOS)
    SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOFOLLOW | SQLITE_OPEN_FILEPROTECTION_COMPLETE
    #else
    SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOFOLLOW
    #endif
  }

  private func protect(_ path: String) throws {
    #if os(iOS)
    try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: path)
    #endif
  }

  private func present(_ path: String, directory: Bool) throws -> Bool {
    var info = stat()
    guard lstat(path, &info) == 0 else {
      if errno == ENOENT { return false }
      throw LoginFailure.unavailable
    }
    guard info.st_uid == geteuid(), info.st_mode & 0o077 == 0,
          info.st_mode & S_IFMT == (directory ? S_IFDIR : S_IFREG),
          directory || (info.st_nlink == 1 && info.st_mode & 0o600 == 0o600)
      else { throw LoginFailure.unavailable }
    if !directory && path.hasSuffix("/todos.sqlite") && info.st_size < 512 { throw LoginFailure.unavailable }
    #if os(iOS)
    if !directory {
      let attributes = try FileManager.default.attributesOfItem(atPath: path)
      guard attributes[.protectionKey] as? FileProtectionType == .complete else { throw LoginFailure.unavailable }
    }
    #endif
    return true
  }

  private func create(_ path: String) throws {
    guard mkdir(path, 0o700) == 0 else { throw LoginFailure.unavailable }
    try protect(path)
  }

  private func initialize(_ path: String) throws {
    let fd = open(path, O_CREAT | O_EXCL | O_NOFOLLOW | O_WRONLY | O_CLOEXEC, 0o600)
    guard fd >= 0, close(fd) == 0 else { throw LoginFailure.unavailable }
    try protect(path)
    var handle: OpaquePointer?
    let result = sqlite3_open_v2(path, &handle, Self.flags, nil)
    defer { sqlite3_close(handle) }
    let sql = """
      PRAGMA trusted_schema=OFF;
      BEGIN IMMEDIATE;
      \(Self.schema);
      PRAGMA application_id=\(Self.application);
      PRAGMA user_version=2;
      COMMIT;
      """
    guard result == SQLITE_OK, let db = handle,
          sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK,
          sqlite3_get_autocommit(db) != 0 else { throw LoginFailure.unavailable }
  }

  private func install(_ parent: String, _ destination: String) throws {
    let temporary = parent + "/." + UUID().uuidString + ".partial"
    try create(temporary)
    var published = false
    defer { if !published { try? FileManager.default.removeItem(atPath: temporary) } }
    try initialize(temporary + "/todos.sqlite")
    // vx-bot/NOTE: Both windows may see a fresh workspace. Keep the winner's entire directory.
    published = renamex_np(temporary, destination, UInt32(RENAME_EXCL)) == 0
    guard published || errno == EEXIST else { throw LoginFailure.unavailable }
  }

  func prepare() throws -> Location {
    let root = try applicationSupport()
    guard root.isFileURL, root.path.hasPrefix("/") else { throw LoginFailure.unavailable }
    let parent = root.appendingPathComponent(app).path
    if mkdir(parent, 0o700) != 0, errno != EEXIST { throw LoginFailure.unavailable }
    guard try present(parent, directory: true) else { throw LoginFailure.unavailable }
    let directory = parent + "/" + name
    if try !present(directory, directory: true) { try install(parent, directory) }
    let file = directory + "/todos.sqlite"
    guard try present(directory, directory: true), try present(file, directory: false)
      else { throw LoginFailure.unavailable }
    // vx-bot/NOTE: Leave legitimate recovery files with their database. Refuse aliases.
    for suffix in ["-journal", "-wal", "-shm"] { _ = try present(file + suffix, directory: false) }
    return Location(path: file, scope: scope)
  }
}
