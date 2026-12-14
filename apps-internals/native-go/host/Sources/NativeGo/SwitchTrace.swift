import CryptoKit
import Foundation
#if os(iOS)
import UIKit
#endif

// vx-bot/NOTE: A test launch opts into three bundled boot observations. Never record app data or pairing fields.
@MainActor
final class SwitchTrace {
    private struct Event: Encodable {
        let sequence: Int
        let project: String
        let pid: Int
        let sessions: Int
        let binarySHA256: String
    }
    private struct Report: Encodable {
        let run: String
        let family: String
        let system: String
        let bundle: String
        let commit: String
        let events: [Event]
    }

    private let run: String
    private let family: String
    private let output: URL
    private var events: [Event] = []
    private let completed: ((URL) -> Void)?

    init?(request: UUID? = nil, completed: ((URL) -> Void)? = nil) {
        let env = ProcessInfo.processInfo.environment
        guard let token = request?.uuidString.lowercased() ?? env["VX_GO_SWITCH_RUN"],
              UUID(uuidString: token) != nil else { return nil }
        self.completed = completed
        run = token
        #if os(macOS)
        guard env["VX_GO_TEST"] == "1", let path = env["VX_GO_TRACE_DIR"] else { return nil }
        family = "mac"
        let directory = URL(fileURLWithPath: path, isDirectory: true)
        #elseif os(iOS)
        #if targetEnvironment(simulator)
        family = "simulator"
        #else
        switch UIDevice.current.userInterfaceIdiom {
        case .phone: family = "iphone"
        case .pad: family = "ipad"
        default: return nil
        }
        #endif
        guard let directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        #endif
        if request != nil {
            output = FileManager.default.temporaryDirectory.appendingPathComponent("NativeGo-" + token + ".json")
        } else {
            output = directory.appendingPathComponent("native-go-switch.json")
        }
    }

    func record(_ project: Project, sequence: Int, sessions: Int) {
        guard sequence <= 3, let executable = Bundle.main.executableURL,
              let binary = try? Data(contentsOf: executable, options: .mappedIfSafe),
              let bundle = Bundle.main.bundleIdentifier,
              let commit = Bundle.main.object(forInfoDictionaryKey: "VXRevision") as? String else { return }
        let digest = SHA256.hash(data: binary).map { String(format: "%02x", $0) }.joined()
        events.append(Event(sequence: sequence, project: project.rawValue, pid: Int(getpid()),
                            sessions: sessions, binarySHA256: digest))
        let report = Report(run: run, family: family, system: ProcessInfo.processInfo.operatingSystemVersionString,
                            bundle: bundle, commit: commit, events: events)
        do {
            guard completed == nil || events.count == 3 else { return }
            try JSONEncoder().encode(report).write(to: output, options: .atomic)
            completed?(output)
        } catch {
            NSLog("Native Go could not save the switch report.")
        }
    }
}
