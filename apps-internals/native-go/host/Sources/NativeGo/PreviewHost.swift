import CryptoKit
import ExactCollections
import ExactControls
import ExactCore
import ExactGroupedLists
import ExactKit
import ExactNavigation
import Foundation

struct Project: RawRepresentable, Equatable {
    let rawValue: String
    static let todos = Project(rawValue: "todos")!
    static let inventory = Project(rawValue: "inventory")!
    static let allCases = [todos, inventory]
    var bundled: Bool { Self.allCases.contains(self) }
    var title: String { rawValue.replacingOccurrences(of: "-", with: " ").capitalized }

    init?(rawValue: String) {
        guard rawValue.utf8.count <= 63,
              rawValue.range(of: #"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\z"#, options: .regularExpression) != nil,
              !["constructor", "prototype", "compiled"].contains(rawValue) else { return nil }
        self.rawValue = rawValue
    }
}

@MainActor
final class RecentProjects {
    private let defaults: UserDefaults?
    private let key = "NativeGoRecentProjects"
    private(set) var items: [Project]
    init() {
        let checking = ProcessInfo.processInfo.environment["VX_GO_CHECK"] == "1"
        let store = ExactEnv.agentMode || checking ? nil : UserDefaults.standard
        defaults = store
        items = Array((store?.stringArray(forKey: key) ?? []).compactMap(Project.init(rawValue:)).prefix(5))
    }
    func opened(_ project: Project) {
        items = [project] + items.filter { $0 != project }.prefix(4)
        defaults?.set(items.map(\.rawValue), forKey: key)
    }
    func clear() {
        items = []
        defaults?.removeObject(forKey: key)
    }
}

private struct Receipt: Decodable {
    struct Payload: Decodable {
        let bytes: Int
        let sha256: String

        func accepts(_ data: Data) -> Bool {
            data.count == bytes && SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == sha256
        }
    }
    let abi: Int
    let version: Int
    let grantSources: [String]
    let rustSources: [String]
    let surfaces: [String: String]
    let androidPermissions: [String]
    let backendOrigin: String?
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
    private var trace = SwitchTrace()
    private(set) var session: ExactSession?
    private(set) var project: Project?
    private(set) var sequence = 0
    private(set) var live: LivePreview?
    private(set) var status = "Bundled"
    let recent = RecentProjects()
    private var lastPayload: PreviewPayload?
    private(set) var events: [String] = []
    var statusChanged: ((String) -> Void)?

    private func update(_ value: String) {
        if status == value { return }
        status = value
        events.append(value)
        if events.count > 20 { events.removeFirst() }
        statusChanged?(value)
    }

    func pair(_ ticket: Pairing, size: @escaping () -> CGSize, display: @escaping (ExactView) -> Void,
              ended: @escaping (String) -> Void) throws {
        guard live == nil, project == nil || (project == ticket.project && session != nil) else {
            throw PreviewError.incompatible("Select the matching project before pairing.")
        }
        trace = nil
        let expected = ticket.project
        project = expected
        let link = LivePreview(ticket)
        live = link
        link.start(apply: { [weak self, weak link] payload in
            guard let self, let link, self.live === link, self.project == expected else { throw CancellationError() }
            let next = try self.generation(expected, payload)
            if self.session == nil {
                display(try self.open(expected, generation: next, size: size()))
                self.lastPayload = payload
                return true
            }
            guard self.app.sessions.count == 1 else { throw CancellationError() }
            switch self.app.applyGeneration(next, label: expected.rawValue, commit: { true }) {
            case .applied: self.lastPayload = payload; return true
            case .held: return false
            case .refused(let reason): throw PreviewError.incompatible(reason)
            }
        }, status: { [weak self] value in self?.update(value) }, ended: ended)
    }

    init() {
        ExactGroupedLists.install()
        ExactCollections.install()
        ExactControls.install()
        ExactNavigation.install()
    }

    private func generation(_ project: Project, _ payload: PreviewPayload? = nil) throws -> ExactGeneration {
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("Previews/\(project.rawValue)") else {
            throw PreviewError.incompatible("Missing bundled project.")
        }
        let receipt = try payload?.receipt ?? Data(contentsOf: root.appendingPathComponent("app.module.json"))
        let metadata = try JSONDecoder().decode(Receipt.self, from: receipt)
        let plan = try payload?.plan ?? Data(contentsOf: root.appendingPathComponent("app.plan"))
        let code = try payload?.module ?? Data(contentsOf: root.appendingPathComponent("app.hbc"))
        guard metadata.appId == "app.vezham.native.go", metadata.appId == Bundle.main.bundleIdentifier,
              metadata.abi == 1, metadata.version == 1, metadata.backendOrigin == nil,
              metadata.surfaces.isEmpty, metadata.rustSources.isEmpty, metadata.androidPermissions.isEmpty,
              metadata.grantSources.isEmpty, metadata.grants.isEmpty, metadata.plan.accepts(plan), metadata.module.accepts(code) else {
            throw PreviewError.incompatible("This project needs a matching Native Go build.")
        }
        // The preview host grants no asset namespace to live code.
        let assets = AssetResolver(root: root, names: []) { _ in nil }
        return ExactGeneration(plan: plan, assets: assets, module: ExactModule(receipt: receipt, bytecode: code))
    }

    func select(_ next: Project, size: CGSize) throws -> ExactView {
        guard next.bundled else { throw PreviewError.incompatible("Start this project from Nx.") }
        let candidate = try generation(next)
        close()
        return try open(next, generation: candidate, size: size)
    }

    func reload(size: CGSize) throws -> ExactView {
        guard let project, session != nil else { throw PreviewError.incompatible("No preview is open.") }
        let candidate = try generation(project, lastPayload)
        destroySession()
        return try open(project, generation: candidate, size: size)
    }

    private func open(_ next: Project, generation candidate: ExactGeneration, size: CGSize) throws -> ExactView {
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
        recent.opened(next)
        sequence += 1
        trace?.record(next, sequence: sequence, sessions: app.sessions.count)
        if ExactEnv.agentMode { AgentLink.route("preview", fresh) }
        return view
    }

    #if os(iOS) && !targetEnvironment(simulator)
    func beginSwitchCheck(_ run: UUID, completed: @escaping (URL) -> Void) throws {
        guard live == nil, let next = SwitchTrace(request: run, completed: completed) else {
            throw PreviewError.incompatible("Disconnect the live preview before starting the check.")
        }
        close()
        sequence = 0
        trace = next
    }
    #endif

    func close() {
        live?.stop()
        live = nil
        lastPayload = nil
        destroySession()
        project = nil
        update("Bundled")
        events.removeAll()
    }

    private func destroySession() {
        if ExactEnv.agentMode { AgentLink.route("preview", nil) }
        app.disconnect()
        session?.destroy()
        session = nil
    }
}
