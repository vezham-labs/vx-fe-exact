#if os(macOS)
import AppKit
import ExactKit

@main
@MainActor
final class NativeGo: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let host = PreviewHost()
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 660, height: 560),
                                  styleMask: [.titled, .closable, .miniaturizable, .resizable],
                                  backing: .buffered, defer: false)
    private let pane = NSView()
    private lazy var picker = NSSegmentedControl(labels: Project.allCases.map(\.title), trackingMode: .selectOne,
                                                  target: self, action: #selector(selectProject))
    private var control: FileHandle?

    static func main() {
        AgentLink.install()
        if ExactEnv.agentMode { AgentLink.prepareStdio() }
        let app = NSApplication.shared
        let delegate = NativeGo()
        app.setActivationPolicy(ExactEnv.agentMode ? .accessory : .regular)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "Vezham Native Go"
        window.minSize = CGSize(width: 360, height: 340)
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.center()
        let root = window.contentView!
        for view in [picker, pane] {
            view.translatesAutoresizingMaskIntoConstraints = false
            root.addSubview(view)
        }
        NSLayoutConstraint.activate([
            picker.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            picker.topAnchor.constraint(equalTo: root.topAnchor, constant: 12),
            pane.topAnchor.constraint(equalTo: picker.bottomAnchor, constant: 12),
            pane.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            pane.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            pane.trailingAnchor.constraint(equalTo: root.trailingAnchor)
        ])
        root.layoutSubtreeIfNeeded()
        picker.selectedSegment = 0
        selectProject()
        window.makeKeyAndOrderFront(nil)
        if ExactEnv.agentMode { startAgent() } else { NSApp.activate(ignoringOtherApps: true) }
    }

    @objc private func selectProject() {
        let project = Project.allCases[picker.selectedSegment]
        guard host.project != project else { return }
        window.makeFirstResponder(nil)
        do {
            let view = try host.select(project, size: pane.bounds.size)
            view.frame = pane.bounds
            view.autoresizingMask = [.width, .height]
            pane.subviews = [view]
        } catch {
            if ExactEnv.agentMode {
                AgentLink.reply(["error": error.localizedDescription])
                exit(1)
            }
            picker.selectedSegment = Project.allCases.firstIndex { $0 == host.project } ?? -1
            if host.session == nil { pane.subviews = [] }
            NSAlert(error: error).beginSheetModal(for: window)
        }
    }

    private func startAgent() {
        guard let session = host.session else { exit(1) }
        AgentLink.hostState = { [weak self] in
            guard let self else { return [:] }
            return ["project": self.host.project?.rawValue ?? "", "sequence": self.host.sequence,
                    "sessions": ExactApp.shared.sessions.count, "pid": Int(getpid())]
        }
        AgentLink.startStdio(sessions: [("preview", session)])
        // vx-bot/NOTE: The test harness owns pipe 3. Each byte selects one fixed, bundled project.
        if ProcessInfo.processInfo.environment["VX_GO_TEST"] == "1" {
            control = FileHandle(fileDescriptor: 3, closeOnDealloc: false)
            control?.readabilityHandler = { [weak self] handle in
                let data = handle.availableData
                guard !data.isEmpty else { handle.readabilityHandler = nil; return }
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    for index in data.map(Int.init) {
                        guard Project.allCases.indices.contains(index) else {
                            AgentLink.reply(["error": "Unknown preview"])
                            continue
                        }
                        self.picker.selectedSegment = index
                        self.picker.sendAction(self.picker.action, to: self.picker.target)
                        AgentLink.reply(["project": self.host.project?.rawValue ?? "", "sequence": self.host.sequence,
                                         "sessions": ExactApp.shared.sessions.count, "pid": Int(getpid())])
                    }
                }
            }
        }
        AgentLink.reply(["ready": true, "pid": Int(getpid())])
    }

    func windowWillClose(_ notification: Notification) {
        host.close()
        NSApp.terminate(nil)
    }
}
#endif
