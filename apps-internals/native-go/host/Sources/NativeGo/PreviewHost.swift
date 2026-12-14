import CryptoKit
import ExactCollections
import ExactControls
import ExactCore
import ExactGroupedLists
import ExactKit
import ExactNavigation
import Foundation

enum Project: String, CaseIterable {
    case todos, inventory
    var title: String { self == .todos ? "Todos" : "Inventory" }
}

private struct Receipt: Decodable {
    struct Payload: Decodable {
        let bytes: Int
        let sha256: String

        func accepts(_ data: Data) -> Bool {
            data.count == bytes && SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == sha256
        }
    }
    let appId: String
    let grants: String
    let module: Payload
    let plan: Payload
}

enum PreviewError: LocalizedError {
    case incompatible(String)

    var errorDescription: String? {
        switch self {
        case .incompatible(let reason): return "Cannot open preview. \(reason)"
        }
    }
}

@MainActor
final class PreviewHost {
    private let app = ExactApp.shared
    private(set) var session: ExactSession?
    private(set) var project: Project?
    private(set) var sequence = 0

    init() {
        ExactGroupedLists.install()
        ExactCollections.install()
        ExactControls.install()
        ExactNavigation.install()
    }

    private func read(_ project: Project) throws -> ExactGeneration {
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("Previews/\(project.rawValue)") else {
            throw PreviewError.incompatible("Missing bundled project.")
        }
        let receipt = try Data(contentsOf: root.appendingPathComponent("app.module.json"))
        let metadata = try JSONDecoder().decode(Receipt.self, from: receipt)
        let plan = try Data(contentsOf: root.appendingPathComponent("app.plan"))
        let code = try Data(contentsOf: root.appendingPathComponent("app.hbc"))
        guard metadata.appId == "app.vezham.native.go", metadata.appId == Bundle.main.bundleIdentifier,
              metadata.grants.isEmpty, metadata.plan.accepts(plan), metadata.module.accepts(code) else {
            throw PreviewError.incompatible("This project needs a matching Native Go build.")
        }
        // vx-bot/NOTE: The two local fixtures have no shared asset or persistent storage access.
        let assets = AssetResolver(root: root, names: []) { _ in nil }
        return ExactGeneration(plan: plan, assets: assets, module: ExactModule(receipt: receipt, bytecode: code))
    }

    func select(_ next: Project, size: CGSize) throws -> ExactView {
        let candidate = try read(next)
        close()
        // vx-bot/NOTE: Exact applies a generation to every live session. Validate with no outgoing runtime.
        guard app.sessions.isEmpty else { throw PreviewError.incompatible("Another session is active.") }
        switch app.applyGeneration(candidate, label: next.rawValue, commit: { true }) {
        case .applied: break
        case .held(let reason), .refused(let reason): throw PreviewError.incompatible(reason)
        }
        let fresh = app.makeSession(label: next.rawValue)
        if ExactEnv.agentFreezes { fresh.clock = 0 }
        let view = ExactView(session: fresh)
        _ = fresh.boot(size: size)
        if let error = fresh.bootError {
            fresh.destroy()
            throw PreviewError.incompatible(error)
        }
        session = fresh
        project = next
        sequence += 1
        if ExactEnv.agentMode { AgentLink.route("preview", fresh) }
        return view
    }

    func close() {
        if ExactEnv.agentMode { AgentLink.route("preview", nil) }
        app.disconnect()
        session?.destroy()
        session = nil
        project = nil
    }
}
