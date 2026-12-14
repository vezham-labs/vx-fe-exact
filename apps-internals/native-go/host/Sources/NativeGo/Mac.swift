#if os(macOS)
import AppKit
import ExactKit

@main
@MainActor
final class NativeGo: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let host = PreviewHost()
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 900, height: 700),
                                  styleMask: [.titled, .closable, .miniaturizable, .resizable],
                                  backing: .buffered, defer: false)
    private var pane: NSView { window.contentView! }
    private let warning = NSTextField(labelWithString: "")
    private var control: FileHandle?
    private var pending: URL?
    private var ready = false

    static func main() {
        AgentLink.install()
        if ExactEnv.agentMode { AgentLink.prepareStdio() }
        let app = NSApplication.shared
        let delegate = NativeGo()
        app.setActivationPolicy(ExactEnv.agentMode ? .accessory : .regular)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard let url = urls.first, Pairing.project(for: url) != nil else { return }
        if ready { pairDialog(url) } else { pending = url }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.minSize = CGSize(width: 390, height: 460)
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.center()
        menu()
        host.statusChanged = { [weak self] status in self?.status(status) }
        ready = true
        if ExactEnv.agentMode {
            select(.todos)
            startAgent()
        } else if ProcessInfo.processInfo.environment["VX_GO_PIPE"] == "1" {
            // The Nx launcher sends the single-use code on a private pipe, never in the URL.
            let input = FileHandle(fileDescriptor: 3, closeOnDealloc: true)
            let code = try? input.read(upToCount: 256)
            pair(String(decoding: code ?? Data(), as: UTF8.self))
        } else {
            home()
        }
        window.makeKeyAndOrderFront(nil)
        if let pending { pairDialog(pending); self.pending = nil }
        if !ExactEnv.agentMode { NSApp.activate(ignoringOtherApps: true) }
    }

    private func menu() {
        let bar = NSMenu()
        func group(_ title: String, _ entries: [(String, Selector, String)]) {
            let item = bar.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let list = NSMenu(title: title)
            item.submenu = list
            for (name, action, key) in entries {
                let command = list.addItem(withTitle: name, action: action, keyEquivalent: key)
                command.target = self
            }
        }
        group("Native Go", [("Home", #selector(home), "0"), ("Quit Native Go", #selector(quit), "q")])
        let edit = bar.addItem(withTitle: "Edit", action: nil, keyEquivalent: "")
        edit.submenu = NSMenu(title: "Edit")
        for (name,key) in [("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")] {
            edit.submenu?.addItem(withTitle: name, action: NSSelectorFromString(name == "Select All" ? "selectAll:" : name.lowercased()+":"), keyEquivalent: key)
        }
        group("Developer", [
            ("Developer Menu…", #selector(developer), "d"), ("Reload", #selector(reload), "r"),
            ("Toggle Live Refresh", #selector(toggle), ""), ("Session Log", #selector(log), "l"),
            ("Pair Project…", #selector(pairTapped), "p"), ("Disconnect", #selector(disconnect), ""),
            ("Switch Project", #selector(home), "1"), ("Close Window", #selector(quit), "w")
        ])
        NSApp.mainMenu = bar
    }

    @objc private func quit() { window.close() }
    @objc private func developer() {
        guard let list = NSApp.mainMenu?.items.last?.submenu else { return }
        list.popUp(positioning: nil, at: NSPoint(x: pane.bounds.midX, y: pane.bounds.midY), in: pane)
    }
    @objc private func home() {
        host.close()
        window.title = "Vezham Native Go"
        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 9
        stack.translatesAutoresizingMaskIntoConstraints = false
        func heading(_ text: String, _ size: CGFloat) {
            let label = NSTextField(labelWithString: text)
            label.font = .systemFont(ofSize: size, weight: .semibold)
            stack.addArrangedSubview(label)
        }
        func button(_ title: String, _ action: Selector, _ project: Project? = nil) {
            let button = NSButton(title: title, target: self, action: action)
            button.identifier = project.map { .init($0.rawValue) }
            button.widthAnchor.constraint(equalToConstant: 300).isActive = true
            stack.addArrangedSubview(button)
        }
        heading("Native Go", 28)
        button("Pair a project…", #selector(pairTapped))
        if !host.recent.items.isEmpty {
            heading("Recent projects", 14)
            for p in host.recent.items { button(p.title + (p.bundled ? "" : " · Pair…"), #selector(openProject(_:)), p) }
            button("Clear Recent Projects", #selector(clear))
        }
        heading("Offline examples", 14)
        for p in Project.allCases { button(p.title, #selector(openProject(_:)), p) }
        let hint = NSTextField(labelWithString: "⌘D opens developer controls during a preview.")
        hint.textColor = .secondaryLabelColor
        stack.addArrangedSubview(hint)
        pane.subviews = [stack]
        NSLayoutConstraint.activate([stack.centerXAnchor.constraint(equalTo: pane.centerXAnchor),
                                     stack.centerYAnchor.constraint(equalTo: pane.centerYAnchor)])
    }

    @objc private func clear() { host.recent.clear(); home() }
    @objc private func openProject(_ sender: NSButton) {
        guard let id = sender.identifier?.rawValue, let project = Project(rawValue: id) else { return }
        if project.bundled { select(project) } else { pairDialog(nil, expected: project) }
    }

    private func display(_ view: ExactView) {
        view.frame = pane.bounds
        view.autoresizingMask = [.width, .height]
        pane.subviews = [view]
        status(host.status)
    }

    private func status(_ value: String) {
        window.title = host.project.map { $0.title + " — " + value } ?? "Vezham Native Go"
        warning.removeFromSuperview()
        guard value == "Compile error" || value == "Reconnecting" || (host.project != nil && host.session == nil) else { return }
        warning.stringValue = value == "Compile error" ? "Build failed. Check the Nx terminal and save again." : value
        warning.drawsBackground = true
        warning.backgroundColor = .windowBackgroundColor
        warning.textColor = value == "Compile error" ? .systemRed : .secondaryLabelColor
        warning.translatesAutoresizingMaskIntoConstraints = false
        pane.addSubview(warning)
        NSLayoutConstraint.activate([warning.centerXAnchor.constraint(equalTo: pane.centerXAnchor),
                                     warning.topAnchor.constraint(equalTo: pane.topAnchor, constant: 12)])
    }
    @objc private func log() {
        let alert = NSAlert()
        alert.messageText = host.project?.title ?? "Native Go"
        alert.informativeText = host.events.isEmpty ? "No live events." : host.events.joined(separator: "\n")
        alert.beginSheetModal(for: window)
    }
    @objc private func reload() {
        guard host.session != nil else { return }
        do { display(try host.reload(size: pane.bounds.size)) } catch { failure(error) }
    }
    @objc private func toggle() { host.live?.paused.toggle() }
    @objc private func disconnect() {
        guard let project = host.project else { return }
        if project.bundled { host.close(); select(project) } else { home() }
    }
    @objc private func pairTapped() { pairDialog(nil) }
    private func pairDialog(_ url: URL?, expected: Project? = nil) {
        guard window.attachedSheet == nil else { return }
        let alert = NSAlert()
        alert.messageText = "Pair with " + ((expected ?? url.flatMap(Pairing.project(for:)))?.title ?? "a project")
        alert.informativeText = "Paste the private pairing code from your Nx workspace."
        let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        alert.addButton(withTitle: "Pair")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { [weak self] result in
            defer { field.stringValue = "" }
            if result == .alertFirstButtonReturn { self?.pair(field.stringValue, url, expected: expected) }
        }
    }

    private func pair(_ code: String, _ invitation: URL? = nil, expected: Project? = nil) {
        do {
            let ticket = try Pairing(code, invitation: invitation)
            guard expected == nil || ticket.project == expected else { throw PreviewError.incompatible("Wrong project.") }
            host.close()
            pane.subviews = []
            if ticket.project.bundled { select(ticket.project) }
            try host.pair(ticket, size: { [weak self] in self?.pane.bounds.size ?? .zero },
                          display: { [weak self] in self?.display($0) }) { [weak self] message in
                self?.disconnect()
                if !ExactEnv.agentMode { self?.failure(PreviewError.incompatible(message)) }
            }
        } catch { failure(error) }
    }

    private func failure(_ error: Error) {
        if ExactEnv.agentMode {
            AgentLink.reply(["error": error.localizedDescription])
            exit(1)
        }
        NSAlert(error: error).beginSheetModal(for: window)
    }

    private func select(_ project: Project) {
        guard host.project != project || host.live != nil else { return }
        window.makeFirstResponder(nil)
        do { display(try host.select(project, size: pane.bounds.size)) }
        catch { if host.session == nil { home() }; failure(error) }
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
                        if (249...253).contains(index) {
                            switch index {
                            case 249: self.clear()
                            case 250: self.toggle()
                            case 251: self.reload()
                            case 252: self.home()
                            default: break
                            }
                            AgentLink.reply(["sessions": ExactApp.shared.sessions.count, "recent": self.host.recent.items.map(\.rawValue),
                                             "fullWindow": self.pane.subviews.first is ExactView && self.pane.subviews.first?.frame == self.pane.bounds,
                                             "warning": self.warning.superview != nil, "status": self.host.status,
                                             "paused": self.host.live?.paused ?? false, "events": self.host.events.count])
                            continue
                        }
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
                        self.select(Project.allCases[index])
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
