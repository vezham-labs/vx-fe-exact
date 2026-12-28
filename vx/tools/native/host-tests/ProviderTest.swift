import ExactAppModules
import ExactModules
import Foundation

// vx-bot/NOTE: Only the test transport is local. The generated Exact adapters decode the arguments and call the real Swift providers.
@main
struct ProviderTest {
  struct Request: Decodable {
    let op: String
    let args: [String: String]
  }

  @MainActor
  static func main() async throws {
    let todos = TodoStoreModule(context: ExactModuleContext())
    let notes = NotebookModule(context: ExactModuleContext())
    defer {
      todos.destroy()
      notes.destroy()
    }
    var next: UInt64 = 0
    while let line = readLine() {
      next += 1
      let request = try JSONDecoder().decode(Request.self, from: Data(line.utf8))
      let context = CallContext(
        sessionId: 1, generation: 1, owner: 1, requestId: next, origin: .app,
        userActivation: false, foreground: true)
      let args = try JSONEncoder().encode(request.args)
      let output: Data
      do {
        let value: Data
        switch request.op {
        case "readBook", "writeBook":
          value = try await LocalNotebookInvoke(notes, request.op, context, args)
        default:
          value = try await LocalTodoStoreInvoke(todos, request.op, context, args)
        }
        output = Data("{\"value\":".utf8) + value + Data("}\n".utf8)
      } catch {
        output = Data("{\"error\":\"refused\"}\n".utf8)
      }
      try FileHandle.standardOutput.write(contentsOf: output)
    }
  }
}
