import ExactAppModules
import Foundation
import struct ExactModules.CallContext

// vx-bot/NOTE: One volatile lease per Exact module instance. Only an opaque epoch reaches TypeScript.
@MainActor
final class TodoAccount {
  struct Lease {
    let account: String
    let workspace: String
    let epoch: String
    let credential: WorkspaceCredential
    let database: WorkspaceDatabase
    let deadline: ContinuousClock.Instant
    var ready = false
  }

  private struct Grant: Decodable {
    let accountId: String
    let workspaceId: String
    let role: String
    let ttlMs: Int
  }

  private var active: Lease?
  private var client: AppleLogin?
  private var timer: Task<Void, Never>?
  private var destroyed = false

  private func reset() {
    let credential = active?.credential
    active = nil
    if let credential { Task { _ = await credential.discard() } }
    timer?.cancel()
    timer = nil
    client?.close()
    client = nil
  }

  func destroy() {
    destroyed = true
    reset()
  }

  private func current() -> Lease? {
    if let active, active.deadline <= .now { reset() }
    return active
  }

  // vx-bot/NOTE: Recheck after every suspension so a delayed read cannot reopen a closed window.
  private func token(for lease: Lease) async throws -> String {
    guard let value = try? await lease.credential.read() else {
      if current()?.epoch == lease.epoch { reset() }
      throw LoginFailure.rejected
    }
    guard current()?.epoch == lease.epoch, !Task.isCancelled else { throw LoginFailure.rejected }
    return value
  }

  func checked(_ epoch: String? = nil) async -> Lease? {
    guard let lease = current(), epoch == nil || epoch == lease.epoch,
          (try? await token(for: lease)) != nil else { return nil }
    return lease
  }

  func enter(_ context: ExactModuleContext, _ workspace: String) async throws -> String {
    guard !destroyed, current() == nil, client == nil,
          workspace.wholeMatch(of: #/[a-z][a-z0-9-]{0,62}/#) != nil
      else { throw LoginFailure.rejected }
    let credential = try WorkspaceCredential(group: CredentialHost.group, application: AppleLogin.scheme)
    let auth = try makeAppleLogin(context)
    client = auth
    var issued: String?
    do {
      let (token, expires) = try await auth.signIn()
      issued = token
      let start = ContinuousClock.now
      let (status, data) = try await auth.api("/auth/native/" + workspace, "", token)
      guard client === auth, !Task.isCancelled, status == 200,
            let grant = try? JSONDecoder().decode(Grant.self, from: data),
            grant.accountId.wholeMatch(of: #/[a-z][a-z0-9-]{0,62}/#) != nil,
            grant.workspaceId == workspace,
            grant.role == "editor", (1...900000).contains(grant.ttlMs)
        else { throw LoginFailure.rejected }
      let end = min(expires, start + .milliseconds(grant.ttlMs))
      guard end > .now else { throw LoginFailure.rejected }
      try await credential.store(token)
      guard client === auth, !Task.isCancelled, end > .now else { throw LoginFailure.rejected }
      let epoch = UUID().uuidString.lowercased()
      active = Lease(account: grant.accountId, workspace: grant.workspaceId, epoch: epoch,
                     credential: credential, database: auth.database(grant.accountId, grant.workspaceId),
                     deadline: end)
      timer = Task { [weak self] in
        try? await Task.sleep(until: end, clock: .continuous)
        if !Task.isCancelled, self?.active?.epoch == epoch { self?.reset() }
      }
      return epoch
    } catch {
      _ = await credential.discard()
      if let token = issued { _ = await auth.revoke(token) }
      if client === auth { reset() }
      throw LoginFailure.rejected
    }
  }

  func leave(_ epoch: String) async throws -> Bool {
    guard let session = current(), session.epoch == epoch, let auth = client else { return false }
    active = nil
    timer?.cancel()
    timer = nil
    client = nil
    auth.cancelRequests()
    defer { auth.close() }
    let (token, removed) = await session.credential.take()
    var revoked = false
    if let token { revoked = await auth.revoke(token) }
    guard removed else { throw LoginFailure.unavailable }
    return revoked
  }

  func exchange(_ args: LocalTodoStore_ExchangeArgs) async throws -> String {
    guard let session = current(), session.epoch == args.epoch, let auth = client
      else { throw LoginFailure.rejected }
    let base = "/api/v1/workspaces/" + session.workspace
    guard args.path.hasPrefix(base), args.path.utf8.count <= 160, args.body.utf8.count <= 8192
      else { throw LoginFailure.rejected }
    let suffix = args.path.dropFirst(base.count)
    let first = args.body.isEmpty && suffix == "/changes?after=0"
    guard first || session.ready,
          args.body.isEmpty ? suffix.wholeMatch(of: #/\/changes\?after=[0-9]+/#) != nil : suffix == "/mutations"
      else { throw LoginFailure.rejected }
    let token = try await token(for: session)
    let status: Int, data: Data
    do {
      (status, data) = try await auth.api(args.path, args.body, token, account: session.account)
    } catch { throw LoginFailure.unavailable }
    guard current()?.epoch == args.epoch, client === auth, !Task.isCancelled else { throw LoginFailure.rejected }
    if status == 401 || status == 403 {
      reset()
      return #"{"status":\#(status),"text":"{}"}"#
    }
    guard await checked(args.epoch) != nil else { throw LoginFailure.rejected }
    if first && status == 200 {
      struct Feed: Decodable { let cursor: Int; let items: [Row]; let more: Bool }
      struct Row: Decodable {}
      guard let feed = try? JSONDecoder().decode(Feed.self, from: data), feed.cursor >= 0
        else { throw LoginFailure.rejected }
      active?.ready = true
    }
    guard let text = String(data: data, encoding: .utf8) else { throw LoginFailure.rejected }
    let encoded = try JSONSerialization.data(withJSONObject: ["status": status, "text": text])
    return String(decoding: encoded, as: UTF8.self)
  }
}

extension TodoStoreModule {
  func require(_ epoch: String, _ key: String) async throws -> WorkspaceDatabase.Location {
    guard let lease = await account.checked(epoch), lease.ready,
          key == "[\"\(lease.account)\",\"\(lease.workspace)\"]" else { throw LoginFailure.rejected }
    let location = try await lease.database.prepare()
    guard await account.checked(epoch) != nil else { throw LoginFailure.rejected }
    return location
  }

  func enter(context request: CallContext, args: LocalTodoStore_EnterArgs) async throws -> String {
    guard request.foreground && request.userActivation else { throw LoginFailure.rejected }
    return try await account.enter(context, args.workspace)
  }

  func leave(context: CallContext, args: LocalTodoStore_LeaveArgs) async throws -> Bool {
    try await account.leave(args.epoch)
  }

  func profile(context: CallContext, args: LocalTodoStore_ProfileArgs) async throws -> String {
    guard let lease = await account.checked() else { return "null" }
    let remaining = (lease.deadline - .now).components
    let ms = remaining.seconds * 1000 + remaining.attoseconds / 1_000_000_000_000_000
    let data = try JSONSerialization.data(withJSONObject: [
      "accountId": lease.account, "workspaceId": lease.workspace,
      "epoch": lease.epoch, "lifetime": max(1, ms)
    ])
    return String(decoding: data, as: UTF8.self)
  }

  func exchange(context: CallContext, args: LocalTodoStore_ExchangeArgs) async throws -> String {
    try await account.exchange(args)
  }
}
