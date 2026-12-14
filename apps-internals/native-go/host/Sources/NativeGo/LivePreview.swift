import CryptoKit
import Foundation

struct PreviewPayload: Decodable {
    let receipt: Data
    let plan: Data
    let module: Data
}

private struct Reply: Decodable {
    let project: String
    let revision: Int
    let failure: Bool
    let generation: PreviewPayload?
}

private final class RefuseRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct Pairing {
    let project: Project
    let port: UInt16
    let id: String
    var key: SymmetricKey
    let client: String
    let origin: String

    static func project(for url: URL) -> Project? {
        guard url.scheme == "vxnativego", url.host == "pair", url.user == nil, url.password == nil,
              url.port == nil, url.fragment == nil else { return nil }
        return Project(rawValue: String(url.path.dropFirst()))
    }

    init(_ code: String, invitation: URL? = nil) throws {
        let fields = code.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: ".")
        guard fields.count == 4, let project = Project(rawValue: fields[0]), let port = UInt16(fields[1]), port > 1023,
              fields[2].count == 32, fields[3].count == 64,
              (fields[2] + fields[3]).allSatisfy({ $0.isHexDigit && !$0.isUppercase }),
              invitation == nil || invitation?.absoluteString == "vxnativego://pair/\(fields[0])?port=\(port)&id=\(fields[2])",
              let file = Bundle.main.url(forResource: "PreviewClient", withExtension: "json") else {
            throw PreviewError.incompatible("Use a fresh code from the matching workspace.")
        }
        self.project = project
        self.port = port
        id = fields[2]
        key = SymmetricKey(data: Data(fields[3].utf8))
        struct Client: Decodable { let httpsHost: String? }
        let configuration = try Data(contentsOf: file)
        client = configuration.base64EncodedString()
        if let host = try JSONDecoder().decode(Client.self, from: configuration).httpsHost {
            guard host.range(of: "^[a-z0-9.-]+$", options: .regularExpression) != nil else {
                throw PreviewError.incompatible("Invalid worker hostname in this build.")
            }
            origin = "https://" + host
        } else {
            #if os(iOS) && !targetEnvironment(simulator)
            throw PreviewError.incompatible("A physical device needs a client built for a private HTTPS worker.")
            #else
            origin = "http://127.0.0.1"
            #endif
        }
    }
}

// The signed app supplies the origin. Invitations only select a project, port and nonce.
@MainActor
final class LivePreview {
    private var ticket: Pairing
    private let network: URLSession
    private var work: Task<Void, Never>?
    private var counter = 0
    private var revision = 0
    private var paired = false
    var paused = false

    init(_ ticket: Pairing) {
        self.ticket = ticket
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 4
        config.timeoutIntervalForResource = 8
        network = URLSession(configuration: config, delegate: RefuseRedirect(), delegateQueue: nil)
    }

    private func sign(_ bytes: Data) -> String {
        HMAC<SHA256>.authenticationCode(for: bytes, using: ticket.key).map { String(format: "%02x", $0) }.joined()
    }

    private func request(_ op: String) -> (URLRequest, String) {
        counter += 1
        let nonce = UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "")
        let message = [ticket.id, ticket.project.rawValue, op, String(counter), String(revision), nonce].joined(separator: "/")
        var request = URLRequest(url: URL(string: "\(ticket.origin):\(ticket.port)/\(op)")!)
        request.httpMethod = "POST"
        request.setValue(String(counter), forHTTPHeaderField: "vx-counter")
        request.setValue(String(revision), forHTTPHeaderField: "vx-revision")
        request.setValue(nonce, forHTTPHeaderField: "vx-request")
        request.setValue(ticket.client, forHTTPHeaderField: "vx-client")
        request.setValue(sign(Data(message.utf8)), forHTTPHeaderField: "vx-proof")
        return (request, nonce)
    }

    private func fetch() async throws -> Reply? {
        let (req, nonce) = request(paired ? "poll" : "pair")
        let (data, raw) = try await network.data(for: req)
        try Task.checkCancellation()
        guard let response = raw as? HTTPURLResponse else { throw PreviewError.incompatible("Invalid response.") }
        if response.statusCode == 412 { throw PreviewError.incompatible("Use the matching Native Go build.") }
        guard response.statusCode == 200, data.count < 5 * 1024 * 1024,
              response.value(forHTTPHeaderField: "vx-signature") == sign(Data((nonce + "/").utf8) + data) else {
            throw PreviewError.incompatible("Access ended. Pair again.")
        }
        if !paired {
            struct Accepted: Decodable { let project: String; let sessionKey: String }
            let accepted = try JSONDecoder().decode(Accepted.self, from: data)
            guard accepted.project == ticket.project.rawValue, accepted.sessionKey.utf8.count == 64,
                  accepted.sessionKey.allSatisfy({ $0.isHexDigit && !$0.isUppercase }) else {
                throw PreviewError.incompatible("Invalid pairing response.")
            }
            ticket.key = SymmetricKey(data: Data(accepted.sessionKey.utf8))
            paired = true
            return nil
        }
        let reply = try JSONDecoder().decode(Reply.self, from: data)
        guard reply.project == ticket.project.rawValue, reply.revision >= revision,
              (reply.revision > revision) == (reply.generation != nil) else {
            throw PreviewError.incompatible("Unexpected preview revision.")
        }
        return reply
    }

    func start(apply: @escaping (PreviewPayload) throws -> Bool, status: @escaping (String) -> Void,
               ended: @escaping (String) -> Void) {
        work = Task { [weak self] in
            guard let self else { return }
            var failures = 0
            status("Pairing")
            while !Task.isCancelled {
                do {
                    guard let packet = try await fetch() else { continue }
                    try Task.checkCancellation()
                    failures = 0
                    if !paused, let payload = packet.generation, try apply(payload) { revision = packet.revision }
                    status(paused ? "Refresh paused" : packet.failure ? "Compile error" : revision == 0 ? "Building" : "Live \(revision)")
                } catch {
                    if Task.isCancelled { return }
                    failures += 1
                    if error is URLError && failures < 8 {
                        status("Reconnecting")
                    } else {
                        ended((error as? PreviewError)?.localizedDescription ?? "Preview unavailable.")
                        return
                    }
                }
                try? await Task.sleep(nanoseconds: failures == 0 ? 600_000_000 : 1_000_000_000)
            }
        }
    }

    func stop() {
        work?.cancel()
        work = nil
        network.invalidateAndCancel()
        if paired {
            let closing = URLSession(configuration: .ephemeral, delegate: RefuseRedirect(), delegateQueue: nil)
            var req = request("close").0
            req.timeoutInterval = 2
            closing.dataTask(with: req).resume()
            closing.finishTasksAndInvalidate()
        }
        paired = false
    }
}