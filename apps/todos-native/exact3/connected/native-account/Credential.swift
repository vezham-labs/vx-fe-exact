import CryptoKit
import Foundation
import LocalAuthentication
import Security

// vx-bot/NOTE: A separate Keychain item and in-memory wrapping key per login. An interrupted
// cleanup leaves only ciphertext after the window closes. Restart always needs a new login.
actor WorkspaceCredential {
  private let group: String
  private let item = UUID().uuidString
  private var key: SymmetricKey?

  init(group: String?, application: String) throws {
    guard let group, group.prefix(10).wholeMatch(of: #/[A-Z0-9]{10}/#) != nil,
          group.dropFirst(10) == "." + application else { throw LoginFailure.unavailable }
    self.group = group
  }

  private func selector() -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "app.vezham.todos.exact3.connected.access.v1",
      kSecAttrAccessGroup as String: group,
      kSecAttrAccount as String: item,
      kSecUseDataProtectionKeychain as String: true,
      kSecAttrSynchronizable as String: false
    ]
  }

  func store(_ token: String) throws {
    guard key == nil else { throw LoginFailure.rejected }
    let secret = SymmetricKey(size: .bits256)
    let box = try AES.GCM.seal(Data(token.utf8), using: secret)
    guard let bytes = box.combined else { throw LoginFailure.unavailable }
    var attributes = selector()
    attributes[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    attributes[kSecValueData as String] = bytes
    guard CredentialHost.add(attributes) == errSecSuccess else { throw LoginFailure.unavailable }
    key = secret
    guard (try? read()) == token else {
      _ = discard()
      throw LoginFailure.unavailable
    }
  }

  func read() throws -> String {
    guard let key else { throw LoginFailure.rejected }
    let context = LAContext()
    context.interactionNotAllowed = true
    var query = selector()
    query[kSecUseAuthenticationContext as String] = context
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    query[kSecReturnData as String] = true
    guard let bytes = CredentialHost.read(query),
          let box = try? AES.GCM.SealedBox(combined: bytes),
          let data = try? AES.GCM.open(box, using: key),
          let value = String(data: data, encoding: .utf8)
      else { throw LoginFailure.unavailable }
    return value
  }

  func discard() -> Bool {
    guard key != nil else { return true }
    key = nil
    let status = CredentialHost.remove(selector())
    return status == errSecSuccess || status == errSecItemNotFound
  }

  func take() -> (token: String?, removed: Bool) {
    let value = try? read()
    return (value, discard())
  }
}
