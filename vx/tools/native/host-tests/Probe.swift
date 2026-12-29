#if VX_TODOS_LOGIN_FIXTURE && os(macOS)
import ExactAppModules
import ExactModules
import Foundation

@main
struct AccountProbe {
  struct Request: Decodable {
    let op: String
    let args: [String: String]
  }

  // vx-bot/NOTE: Wait until Go asks the issuer about this specific read, then sign out before the issuer replies.
  @MainActor
  static func interrupt(_ todos: TodoStoreModule, _ context: CallContext, _ args: Data, _ epoch: String) async throws -> Data {
    let pending = Task { try? await LocalTodoStoreInvoke(todos, "exchange", context, args) }
    defer { pending.cancel() }
    guard let issuer = ProcessInfo.processInfo.environment["TEST_ISSUER"],
          let barrier = URL(string: issuer + "/pending") else { throw LoginFailure.unavailable }
    let check = URLSession(configuration: .ephemeral, delegate: DirectOnly(), delegateQueue: nil)
    defer { check.invalidateAndCancel() }
    let (_, reply) = try await check.data(for: URLRequest(url: barrier, timeoutInterval: 4))
    guard (reply as? HTTPURLResponse)?.statusCode == 204 else { throw LoginFailure.unavailable }
    let end = try JSONEncoder().encode(["epoch": epoch])
    let value = try await LocalTodoStoreInvoke(todos, "leave", context, end)
    guard await pending.value == nil else { throw LoginFailure.rejected }
    return value
  }

  @MainActor
  static func main() async throws {
    let todos = TodoStoreModule(context: ExactModuleContext())
    let other = TodoStoreModule(context: ExactModuleContext())
    defer { todos.destroy(); other.destroy() }
    var next: UInt64 = 0
    // vx-bot/NOTE: Keep the main actor available for the expiry timer and cleanup between commands.
    for try await line in FileHandle.standardInput.bytes.lines {
      next += 1
      let request = try JSONDecoder().decode(Request.self, from: Data(line.utf8))
      let second = request.op.hasPrefix("second-")
      let name = second ? String(request.op.dropFirst(7)) : request.op
      let context = CallContext(
        sessionId: 1, generation: 1, owner: 1, requestId: next, origin: .app,
        userActivation: name == "enter", foreground: true)
      let args = try JSONEncoder().encode(request.args)
      let output: Data
      do {
        let op = name == "background" ? "enter" : name
        let value: Data
        if op == "storage" {
          let counts = CredentialHost.storage.withLock { store in
            if let fault = request.args["fault"] { store.fault = fault }
            return ["items": store.items.count, "adds": store.adds, "deletes": store.deletes]
          }
          value = try JSONEncoder().encode(counts)
        } else if op == "destroy" {
          todos.destroy()
          value = Data("true".utf8)
        } else if op == "interrupt", let epoch = request.args["epoch"] {
          value = try await interrupt(todos, context, args, epoch)
        } else {
          value = try await LocalTodoStoreInvoke(second ? other : todos, op, context, args)
        }
        output = Data("{\"value\":".utf8) + value + Data("}\n".utf8)
      } catch {
        output = Data("{\"error\":\"refused\"}\n".utf8)
      }
      try FileHandle.standardOutput.write(contentsOf: output)
    }
  }
}
#endif
