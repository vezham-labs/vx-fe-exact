import ExactAppModules
import Foundation
import Darwin
import struct ExactModules.CallContext

// vx-bot/NOTE: Disposable simulator and Mac sessions only. No host-selected URLs,
// browser cookies, production secrets or app-wide file access from TypeScript.
final class CrmStoreModule: ExactModule {
  enum Issue: Error { case invalid }
  struct Lease: Decodable, Equatable {
    let oidc: Bool?
    let account, workspace, epoch, token: String
    let contact, port, expires: Int
  }
  private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
      newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
  }
  private func lease(_ epoch: String? = nil) throws -> (Lease, URL) {
    #if os(iOS) && !targetEnvironment(simulator)
    throw Issue.invalid
    #else
    guard let root = ProcessInfo.processInfo.environment["VX_CRM_LAB"],root.hasPrefix("/"),
      let attrs = try? FileManager.default.attributesOfItem(atPath: root),
      attrs[.type] as? FileAttributeType == .typeDirectory,
      attrs[.posixPermissions] as? Int == 0o700 else { throw Issue.invalid }
    let dir = URL(fileURLWithPath: root)
    let file = dir.appendingPathComponent("lease.json")
    let properties = try FileManager.default.attributesOfItem(atPath: file.path)
    guard properties[.type] as? FileAttributeType == .typeRegular,
      properties[.posixPermissions] as? Int == 0o600 else { throw Issue.invalid }
    let p = try JSONDecoder().decode(Lease.self, from: Data(contentsOf: file))
    let now = Int(Date().timeIntervalSince1970 * 1000)
    let validToken = p.oidc == true
      ? p.token.wholeMatch(of: #/[a-zA-Z0-9_-]{43}/#) != nil
      : p.token.wholeMatch(of: #/[a-f0-9]{64}/#) != nil
    guard p.expires > now, p.expires <= now + 900000, epoch == nil || p.epoch == epoch,
      UUID(uuidString:p.epoch) != nil, (1024...65535).contains(p.port),
      p.account.wholeMatch(of: #/[a-z][a-z0-9-]{0,62}/#) != nil,
      p.workspace.wholeMatch(of: #/[a-z][a-z0-9-]{0,62}/#) != nil,
      validToken,
      (1...10000).contains(p.contact) else {throw Issue.invalid}
    return (p,dir.appendingPathComponent("\(p.account).\(p.workspace).\(p.contact).json"))
    #endif
  }
  private func json(_ row:[String:Any]) throws -> String {
    String(decoding:try JSONSerialization.data(withJSONObject:row),as:UTF8.self)
  }
  func profile(context:CallContext,args:LocalCrmStore_ProfileArgs) async throws -> String {
    let (p,_) = try lease()
    return try json(["account":p.account,"workspace":p.workspace,"contact":p.contact,"epoch":p.epoch,
      "ttl":p.expires - Int(Date().timeIntervalSince1970 * 1000)])
  }
  private func snapshot(_ path:URL) throws -> String {
    if !FileManager.default.fileExists(atPath:path.path){return ""}
    let props = try FileManager.default.attributesOfItem(atPath:path.path)
    guard props[.type] as? FileAttributeType == .typeRegular, let size = props[.size] as? Int,
      size > 0, size < 16384 else {throw Issue.invalid}
    return try String(contentsOf:path,encoding:.utf8)
  }
  func read(context:CallContext,args:LocalCrmStore_ReadArgs) async throws -> String {
    try snapshot(lease(args.epoch).1)
  }
  private func update(_ args:LocalCrmStore_ReplaceArgs) throws -> Bool {
    let (_,path) = try lease(args.epoch)
    let fd = open(path.path+".lock",O_RDWR | O_CREAT | O_NOFOLLOW,0o600)
    guard fd>=0 else {throw Issue.invalid}
    defer {close(fd)}
    guard flock(fd,LOCK_EX)==0, try snapshot(path)==args.before, args.after.utf8.count<16384,
      try lease(args.epoch).1 == path else {return false}
    try Data(args.after.utf8).write(to:path,options:.atomic)
    return true
  }
  func replace(context:CallContext,args:LocalCrmStore_ReplaceArgs) async throws -> Bool {try update(args)}
  func identifier(context:CallContext,args:LocalCrmStore_IdentifierArgs) async throws -> String {
    _ = try lease(args.epoch)
    return UUID().uuidString.lowercased()
  }
  private struct Account: Decodable {
    let accountId, workspaceId, role: String
    let ttlMs: Int
  }
  private func exchange(_ session: URLSession, _ p: Lease, _ path: String,
                        role: String? = nil, body: String = "") async throws -> (Int, Data) {
    let host = p.oidc == true ? "localhost" : "127.0.0.1"
    guard let url = URL(string: "http://\(host):\(p.port)\(path)") else { throw Issue.invalid }
    var req = URLRequest(url: url, timeoutInterval: 8)
    req.setValue("Bearer "+p.token, forHTTPHeaderField: "Authorization")
    if let role {
      req.setValue(p.account, forHTTPHeaderField: "X-Vx-Account")
      req.setValue(role, forHTTPHeaderField: "X-Vx-Role")
    }
    if !body.isEmpty {
      req.httpMethod = "POST"
      req.setValue("application/json", forHTTPHeaderField: "Content-Type")
      req.httpBody = Data(body.utf8)
    }
    let (bytes, result) = try await session.data(for: req)
    guard let http = result as? HTTPURLResponse, http.url == url, bytes.count <= 8192,
          http.value(forHTTPHeaderField: "Cache-Control") == "no-store",
          try lease(p.epoch).0 == p else { throw Issue.invalid }
    return (http.statusCode, bytes)
  }
  func request(context: CallContext, args: LocalCrmStore_RequestArgs) async throws -> String {
    let (p, _) = try lease(args.epoch)
    guard args.body.utf8.count <= 8192 else { throw Issue.invalid }
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }

    // vx-bot/NOTE: A local issuer token alone cannot select the queue owner or grant edits.
    // Recheck the Go profile before sending any note content, including a replay.
    var role: String?
    if p.oidc == true {
      let (status, data) = try await exchange(session, p, "/auth/native/\(p.workspace)/crm")
      guard status == 200 else { throw Issue.invalid }
      let account = try JSONDecoder().decode(Account.self, from: data)
      guard account.accountId == p.account, account.workspaceId == p.workspace,
            account.role == "editor" || (account.role == "reader" && args.body.isEmpty),
            (1...900000).contains(account.ttlMs),
            p.expires <= Int(Date().timeIntervalSince1970 * 1000) + account.ttlMs else { throw Issue.invalid }
      role = account.role
    }
    let path = "/api/v1/workspaces/\(p.workspace)/crm/contacts/\(p.contact)"
    let (status, data) = try await exchange(session, p, path, role: role, body: args.body)
    guard let text = String(data: data, encoding: .utf8) else { throw Issue.invalid }
    return try json(["status": status, "text": text])
  }
}
