#if os(macOS)
import ExactAppModules
import Foundation

// vx-bot/NOTE: Only the disposable macOS test executable includes this browser and origin policy.
func allowedLoginOrigin(_ parts: URLComponents, fixtureHost: String) -> Bool {
  parts.scheme == "http" && parts.host == fixtureHost && (parts.port ?? 0) > 1023
}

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
#endif
