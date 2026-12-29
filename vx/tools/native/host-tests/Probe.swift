#if VX_TODOS_LOGIN_FIXTURE && os(macOS)
import ExactAppModules
import ExactModules
import Foundation

private struct FixtureBrowser: LoginBrowser {
  func cancel() {}
  func open(_ url: URL) async throws -> URL {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    let session = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    let (data, reply) = try await session.data(from: url)
    guard (reply as? HTTPURLResponse)?.statusCode == 200,
          let callback = URL(string: String(decoding: data, as: UTF8.self)) else { throw LoginFailure.rejected }
    return callback
  }
}

@MainActor
func makeAppleLogin(_ context: ExactModuleContext) throws -> AppleLogin {
  let env = ProcessInfo.processInfo.environment
  return try AppleLogin(issuer: env["TEST_ISSUER"] ?? "", origin: env["TEST_ORIGIN"] ?? "",
                        client: "todos-apple", browser: FixtureBrowser())
}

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
    defer { todos.destroy() }
    var next: UInt64 = 0
    while let line = readLine() {
      next += 1
      let request = try JSONDecoder().decode(Request.self, from: Data(line.utf8))
      let context = CallContext(
        sessionId: 1, generation: 1, owner: 1, requestId: next, origin: .app,
        userActivation: request.op == "enter", foreground: true)
      let args = try JSONEncoder().encode(request.args)
      let output: Data
      do {
        let op = request.op == "background" ? "enter" : request.op
        let value: Data
        if op == "interrupt", let epoch = request.args["epoch"] {
          value = try await interrupt(todos, context, args, epoch)
        } else {
          value = try await LocalTodoStoreInvoke(todos, op, context, args)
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
