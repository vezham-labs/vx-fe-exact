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
    let token: String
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
    active = nil
    timer?.cancel()
    timer = nil
    client?.close()
    client = nil
  }

  func destroy() {
    destroyed = true
    reset()
  }

  func current() -> Lease? {
    if let active, active.deadline <= .now { reset() }
    return active
  }

  func enter(_ context: ExactModuleContext, _ account: String, _ workspace: String) async throws -> String {
    guard !destroyed, current() == nil, client == nil,
          account.wholeMatch(of: #/[a-z][a-z0-9-]{0,62}/#) != nil,
          workspace.wholeMatch(of: #/[a-z][a-z0-9-]{0,62}/#) != nil
      else { throw LoginFailure.rejected }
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
            grant.accountId == account, grant.workspaceId == workspace,
            grant.role == "editor", (1...900000).contains(grant.ttlMs)
        else { throw LoginFailure.rejected }
      let end = min(expires, start + .milliseconds(grant.ttlMs))
      guard end > .now else { throw LoginFailure.rejected }
      let epoch = UUID().uuidString.lowercased()
      active = Lease(account: grant.accountId, workspace: grant.workspaceId, epoch: epoch, token: token, deadline: end)
      timer = Task { [weak self] in
        try? await Task.sleep(until: end, clock: .continuous)
        if !Task.isCancelled, self?.active?.epoch == epoch { self?.reset() }
      }
      return epoch
    } catch {
      if let token = issued { _ = await auth.revoke(token) }
      if client === auth { reset() }
      throw LoginFailure.rejected
    }
  }

  func leave(_ epoch: String) async -> Bool {
    guard let session = current(), session.epoch == epoch, let auth = client else { return false }
    active = nil
    timer?.cancel()
    timer = nil
    client = nil
    auth.cancelRequests()
    defer { auth.close() }
    return await auth.revoke(session.token)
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
    let status: Int, data: Data
    do {
      (status, data) = try await auth.api(args.path, args.body, session.token, account: session.account)
    } catch { throw LoginFailure.unavailable }
    guard current()?.epoch == args.epoch, client === auth, !Task.isCancelled else { throw LoginFailure.rejected }
    if status == 401 || status == 403 {
      reset()
      return #"{"status":\#(status),"text":"{}"}"#
    }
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
  func current() -> TodoAccount.Lease? { account.current() }

  func require(_ epoch: String, _ key: String) throws {
    guard let lease = current(), lease.ready, lease.epoch == epoch,
          key == "[\"\(lease.account)\",\"\(lease.workspace)\"]" else { throw LoginFailure.rejected }
  }

  func enter(context request: CallContext, args: LocalTodoStore_EnterArgs) async throws -> String {
    guard request.foreground && request.userActivation else { throw LoginFailure.rejected }
    return try await account.enter(context, args.account, args.workspace)
  }

  func leave(context: CallContext, args: LocalTodoStore_LeaveArgs) async throws -> Bool {
    await account.leave(args.epoch)
  }

  func profile(context: CallContext, args: LocalTodoStore_ProfileArgs) async throws -> String {
    guard let lease = current() else { return "null" }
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
