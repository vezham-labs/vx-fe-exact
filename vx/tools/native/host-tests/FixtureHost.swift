#if os(macOS)
import ExactAppModules
import Foundation
import LocalAuthentication
import Security
import os

func applicationSupport() throws -> URL {
  guard let root = ProcessInfo.processInfo.environment["TEST_SUPPORT"], root.hasPrefix("/")
    else { throw LoginFailure.unavailable }
  return URL(fileURLWithPath: root, isDirectory: true)
}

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

// vx-bot/NOTE: A process-local substitute shared across test windows. It has no Keychain API calls.
enum CredentialHost {
  struct State: Sendable {
    var items: [String: Data] = [:]
    var fault = ""
    var deletes = 0
    var adds = 0
  }
  static let storage = OSAllocatedUnfairLock(initialState: State())
  private static let identifier = "VXTEST0001.app.vezham.todos.exact3.connected"
  static var group: String? {
    storage.withLock { state in
      switch state.fault {
      case "absent": return nil
      case "shared": return "VXTEST0001.app.vezham.shared"
      case "prefix": return "bad-prefix.app.vezham.todos.exact3.connected"
      default: return identifier
      }
    }
  }

  private static func validate(_ query: [String: Any], _ count: Int) -> String {
    precondition(!Thread.isMainThread && query.count == count)
    precondition(query[kSecClass as String] as? String == kSecClassGenericPassword as String)
    precondition(query[kSecAttrAccessGroup as String] as? String == identifier)
    precondition(query[kSecAttrService as String] as? String == "app.vezham.todos.exact3.connected.access.v1")
    precondition(query[kSecAttrSynchronizable as String] as? Bool == false)
    precondition(query[kSecUseDataProtectionKeychain as String] as? Bool == true)
    guard let item = query[kSecAttrAccount as String] as? String, UUID(uuidString: item) != nil
      else { preconditionFailure("Expected opaque account") }
    return item
  }

  static func add(_ attributes: [String: Any]) -> OSStatus {
    let id = validate(attributes, 8)
    precondition(attributes[kSecAttrAccessible as String] as? String == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String)
    guard let data = attributes[kSecValueData as String] as? Data, data.count > 28
      else { preconditionFailure("Expected sealed credential") }
    return storage.withLock { state in
      if state.fault == "entitlement" { return errSecMissingEntitlement }
      if state.fault == "duplicate" || state.items[id] != nil { return errSecDuplicateItem }
      state.items[id] = data
      state.adds += 1
      return errSecSuccess
    }
  }

  static func read(_ query: [String: Any]) -> Data? {
    let id = validate(query, 9)
    precondition(query[kSecReturnData as String] as? Bool == true)
    precondition(query[kSecMatchLimit as String] as? String == kSecMatchLimitOne as String)
    precondition((query[kSecUseAuthenticationContext as String] as? LAContext)?.interactionNotAllowed == true)
    return storage.withLock { state in
      switch state.fault {
      case "locked": return nil
      case "missing": state.items[id] = nil; return nil
      case "corrupt": return Data(repeating: 0, count: 128)
      case "swap": return state.items.first { $0.key != id }?.value
      default: return state.items[id]
      }
    }
  }

  static func remove(_ query: [String: Any]) -> OSStatus {
    let id = validate(query, 6)
    return storage.withLock { state in
      state.deletes += 1
      if state.fault == "delete" { return errSecInteractionNotAllowed }
      return state.items.removeValue(forKey: id) == nil ? errSecItemNotFound : errSecSuccess
    }
  }
}
#endif
