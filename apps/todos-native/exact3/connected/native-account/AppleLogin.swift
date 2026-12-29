import AuthenticationServices
import CryptoKit
import Foundation

enum LoginFailure: Error { case unavailable, rejected }

@MainActor
protocol LoginBrowser {
  func open(_ url: URL) async throws -> URL
  func cancel()
}

@MainActor
final class SystemLogin: NSObject, LoginBrowser, ASWebAuthenticationPresentationContextProviding {
  private let window: ASPresentationAnchor
  private var browser: ASWebAuthenticationSession?
  private var pending: CheckedContinuation<URL, Error>?
  private var attempt: UUID?

  init(_ window: ASPresentationAnchor) { self.window = window }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window }

  private func finish(_ id: UUID, _ url: URL?) {
    guard attempt == id, let reply = pending else { return }
    attempt = nil
    pending = nil
    browser = nil
    if let url { reply.resume(returning: url) }
    else { reply.resume(throwing: LoginFailure.rejected) }
  }

  func cancel() {
    guard let id = attempt else { return }
    let session = browser
    finish(id, nil)
    session?.cancel()
  }

  func open(_ url: URL) async throws -> URL {
    guard pending == nil else { throw LoginFailure.unavailable }
    let id = UUID()
    return try await withTaskCancellationHandler {
      try Task.checkCancellation()
      return try await withCheckedThrowingContinuation { reply in
        attempt = id
        pending = reply
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: AppleLogin.scheme) {
          [weak self] url, error in
          let result = error == nil ? url : nil
          Task { @MainActor in self?.finish(id, result) }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = true
        browser = session
        if !session.start() { finish(id, nil) }
      }
    } onCancel: {
      Task { @MainActor [weak self] in
        if self?.attempt == id { self?.cancel() }
      }
    }
  }
}

final class DirectOnly: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

@MainActor
final class AppleLogin {
  static let scheme = "app.vezham.todos.exact3.connected"
  private static let redirect = scheme + ":/oauth"
  private let issuer: String
  private let origin: String
  private let client: String
  private let browser: any LoginBrowser
  private let http: URLSession
  private let resource: URLSession

  init(issuer: String, origin: String, client: String, browser: any LoginBrowser) throws {
    func allowed(_ raw: String, _ host: String) -> Bool {
      guard let parts = URLComponents(string: raw), let name = parts.host,
            !name.isEmpty, parts.user == nil, parts.password == nil,
            parts.query == nil, parts.fragment == nil, parts.path.isEmpty,
            let url = parts.url, url.absoluteString == raw else { return false }
      return allowedLoginOrigin(parts, fixtureHost: host)
    }
    guard allowed(issuer, "127.0.0.1"), allowed(origin, "localhost"),
          client.wholeMatch(of: #/[A-Za-z0-9._-]{1,128}/#) != nil else { throw LoginFailure.unavailable }
    self.issuer = issuer
    self.origin = origin
    self.client = client
    self.browser = browser
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieStorage = nil
    config.httpShouldSetCookies = false
    config.urlCredentialStorage = nil
    config.timeoutIntervalForResource = 12
    http = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
    resource = URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
  }

  func database(_ account: String, _ workspace: String) -> WorkspaceDatabase {
    WorkspaceDatabase(app: Self.scheme, issuer: issuer, origin: origin, client: client,
                      account: account, workspace: workspace)
  }

  func cancelRequests() { resource.invalidateAndCancel() }

  func close() {
    cancelRequests()
    browser.cancel()
    http.invalidateAndCancel()
  }

  private func encode(_ bytes: Data) -> String {
    bytes.base64EncodedString().replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }

  private func random() -> String {
    var generator = SystemRandomNumberGenerator()
    return encode(Data((0..<32).map { _ in UInt8.random(in: .min ... .max, using: &generator) }))
  }

  private func form(_ fields: [String: String]) throws -> String {
    let safe = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
    return try fields.map { key, value in
      guard let text = value.addingPercentEncoding(withAllowedCharacters: safe) else { throw LoginFailure.rejected }
      return key + "=" + text
    }.joined(separator: "&")
  }

  private func request(_ raw: String, body: String = "", token: String? = nil,
                       account: String? = nil) async throws -> (Int, Data) {
    guard let url = URL(string: raw) else { throw LoginFailure.rejected }
    var req = URLRequest(url: url, timeoutInterval: 8)
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    if let token { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
    if let account {
      req.setValue(account, forHTTPHeaderField: "X-Vx-Account")
      req.setValue("editor", forHTTPHeaderField: "X-Vx-Role")
    }
    if !body.isEmpty {
      req.httpMethod = "POST"
      req.setValue(token == nil ? "application/x-www-form-urlencoded" : "application/json", forHTTPHeaderField: "Content-Type")
      req.httpBody = Data(body.utf8)
    }
    let session = token == nil ? http : resource
    let (data, response) = try await session.data(for: req)
    guard let reply = response as? HTTPURLResponse, reply.url == url,
          !(300..<400).contains(reply.statusCode), data.count <= (account == nil ? 16384 : 4194304)
      else { throw LoginFailure.rejected }
    return (reply.statusCode, data)
  }

  private func authorize(_ challenge: String) async throws -> String {
    let state = random()
    let query = try form([
      "client_id": client, "response_type": "code", "state": state,
      "redirect_uri": Self.redirect, "scope": "todos.read todos.write",
      "code_challenge_method": "S256", "code_challenge": challenge, "resource": origin + "/api/v1"
    ])
    guard let url = URL(string: issuer + "/authorize?" + query) else { throw LoginFailure.rejected }
    let response = try await browser.open(url)
    guard response.absoluteString.hasPrefix(Self.redirect + "?"),
          let parts = URLComponents(url: response, resolvingAgainstBaseURL: false),
          parts.fragment == nil, let items = parts.queryItems,
          Set(items.map(\.name)) == Set(["code", "state", "iss"]), items.count == 3,
          items.first(where: { $0.name == "state" })?.value == state,
          items.first(where: { $0.name == "iss" })?.value == issuer,
          let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty,
          code.utf8.count <= 2048 else { throw LoginFailure.rejected }
    return code
  }

  private struct Token: Decodable {
    let access_token: String
    let token_type: String
    let expires_in: Int
    let refresh_token: String?
  }

  func signIn() async throws -> (String, ContinuousClock.Instant) {
    let verifier = random()
    let code = try await authorize(encode(Data(SHA256.hash(data: Data(verifier.utf8)))))
    try Task.checkCancellation()
    let start = ContinuousClock.now
    let (status, data) = try await request(issuer + "/token", body: form([
      "grant_type": "authorization_code", "client_id": client, "code": code, "code_verifier": verifier,
      "redirect_uri": Self.redirect, "resource": origin + "/api/v1"
    ]))
    guard status == 200, let token = try? JSONDecoder().decode(Token.self, from: data),
          token.token_type.lowercased() == "bearer", token.refresh_token == nil,
          (1...900).contains(token.expires_in), token.access_token.utf8.count <= 8192,
          token.access_token.wholeMatch(of: #/[A-Za-z0-9._~+\/-]+=*/#) != nil
      else { throw LoginFailure.rejected }
    return (token.access_token, start + .seconds(token.expires_in))
  }

  func revoke(_ token: String) async -> Bool {
    let result = try? await request(issuer + "/revoke", body: form([
      "client_id": client, "token": token, "token_type_hint": "access_token"
    ]))
    return result?.0 == 200
  }

  func api(_ path: String, _ body: String, _ token: String, account: String? = nil) async throws -> (Int, Data) {
    try await request(origin + path, body: body, token: token, account: account)
  }
}
