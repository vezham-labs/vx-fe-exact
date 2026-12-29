import AuthenticationServices
import ExactAppModules
import Foundation

#if os(iOS)
import UIKit
#endif

@MainActor
func allowedLoginOrigin(_ parts: URLComponents, fixtureHost _: String) -> Bool {
  parts.scheme == "https" && Bundle.main.bundleIdentifier == AppleLogin.scheme
}

@MainActor
func makeAppleLogin(_ context: ExactModuleContext) throws -> AppleLogin {
  #if os(macOS)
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
