import AuthenticationServices
import ExactAppModules
import Foundation
import Security

#if os(iOS)
import UIKit
#endif

func applicationSupport() throws -> URL {
  try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                              appropriateFor: nil, create: true).resolvingSymlinksInPath()
}

@MainActor
func allowedLoginOrigin(_ parts: URLComponents, fixtureHost _: String) -> Bool {
  parts.scheme == "https" && Bundle.main.bundleIdentifier == AppleLogin.scheme
}

@MainActor
func makeAppleLogin(_ context: ExactModuleContext) throws -> AppleLogin {
  #if os(macOS)
  guard let task = SecTaskCreateFromSelf(nil),
        SecTaskCopyValueForEntitlement(task, "com.apple.security.app-sandbox" as CFString, nil) as? Bool == true
    else { throw LoginFailure.unavailable }
  let anchor = context.displayView?.window
  #else
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    .filter { $0.activationState == .foregroundActive }
  let anchor = scenes.count == 1 ? scenes[0].keyWindow : nil
  #endif
  guard let window = anchor, let settings = Bundle.main.infoDictionary,
        let issuer = settings["VxIssuer"] as? String,
        let origin = settings["VxResourceOrigin"] as? String,
        let client = settings["VxPublicClientID"] as? String else { throw LoginFailure.unavailable }
  return try AppleLogin(issuer: issuer, origin: origin, client: client, browser: SystemLogin(window))
}

// vx-bot/NOTE: The signed setting is the full app identifier, including the provisioning prefix.
enum CredentialHost {
  @MainActor
  static var group: String? {
    guard Bundle.main.bundleIdentifier == AppleLogin.scheme else { return nil }
    return Bundle.main.infoDictionary?["VxKeychainGroup"] as? String
  }

  static func add(_ attributes: [String: Any]) -> OSStatus {
    SecItemAdd(attributes as CFDictionary, nil)
  }

  static func read(_ query: [String: Any]) -> Data? {
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }
    return result as? Data
  }

  static func remove(_ query: [String: Any]) -> OSStatus {
    SecItemDelete(query as CFDictionary)
  }
}
