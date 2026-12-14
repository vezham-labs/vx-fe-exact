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
    private lazy var pairing = NSButton(title:"Pair", target:self, action:#selector(showPairing))
    private let connection = NSTextField(labelWithString:"Bundled")
    private var pending: URL?

    func application(_ application: NSApplication, open urls: [URL]) {
        guard let url = urls.first, Pairing.project(for:url) != nil else { return }
        if host.session == nil { pending = url; return }
        pairDialog(url)
    }

    @objc private func showPairing() {
        if host.live != nil { resetPreview(); return }
        pairDialog(nil)
    }

    private func pairDialog(_ invitation: URL?) {
        let alert = NSAlert()
        alert.messageText = "Pair with " + (invitation.flatMap(Pairing.project(for:)) ?? host.project ?? .todos).title
        alert.informativeText = "Paste the private pairing code from your local Nx workspace."
        let field = NSSecureTextField(frame:NSRect(x:0,y:0,width:320,height:24))
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        alert.addButton(withTitle:"Pair")
        alert.addButton(withTitle:"Cancel")
        alert.beginSheetModal(for:window) { [weak self] result in
            defer { field.stringValue = "" }
            if result == .alertFirstButtonReturn { self?.pair(field.stringValue, invitation) }
        }
    }

    private func resetPreview() {
        host.close()
        selectProject()
    }

    private func pair(_ code: String, _ invitation: URL? = nil) {
        do {
            let ticket = try Pairing(code,invitation:invitation)
            guard let index = Project.allCases.firstIndex(of:ticket.project) else { return }
            picker.selectedSegment = index
            resetPreview()
            try host.pair(ticket) { [weak self] message in
                guard let self else { return }
                self.resetPreview()
                self.connection.stringValue = message
            }
        } catch { connection.stringValue = error.localizedDescription }
    }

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
        connection.textColor = .secondaryLabelColor
        connection.lineBreakMode = .byTruncatingTail
        host.statusChanged = { [weak self] status in
            self?.connection.stringValue = status
            self?.pairing.title = status == "Bundled" ? "Pair" : "Disconnect"
        }
        for view in [picker, pane, pairing, connection] {
            view.translatesAutoresizingMaskIntoConstraints = false
            root.addSubview(view)
        }
        NSLayoutConstraint.activate([
            pairing.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant:-12),
            pairing.centerYAnchor.constraint(equalTo: picker.centerYAnchor),
            connection.leadingAnchor.constraint(equalTo: root.leadingAnchor,constant:12),
            connection.trailingAnchor.constraint(lessThanOrEqualTo:picker.leadingAnchor,constant:-6),
            connection.centerYAnchor.constraint(equalTo:picker.centerYAnchor),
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
        if let pending { pairDialog(pending);self.pending=nil }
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
            return ["live": self.host.status, "project": self.host.project?.rawValue ?? "", "sequence": self.host.sequence,
                    "sessions": ExactApp.shared.sessions.count, "pid": Int(getpid())]
        }
        AgentLink.startStdio(sessions: [("preview", session)])
        // vx-bot/NOTE: Only a local test launch can supply a pairing file through the test pipe.
        if ProcessInfo.processInfo.environment["VX_GO_TEST"] == "1" {
            control = FileHandle(fileDescriptor: 3, closeOnDealloc: false)
            control?.readabilityHandler = { [weak self] handle in
                let data = handle.availableData
                guard !data.isEmpty else { handle.readabilityHandler = nil; return }
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    for index in data.map(Int.init) {
                        if index == 254, let path = ProcessInfo.processInfo.environment["VX_GO_TEST_PAIR"],
                           let code = try? String(contentsOfFile:path, encoding:.utf8) {
                            self.pair(code)
                            AgentLink.reply(["pairing": self.host.live != nil])
                            continue
                        }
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
