#if os(iOS)
import ExactKit
import UIKit

@main
final class NativeGo: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting scene: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: scene.role)
        configuration.delegateClass = PreviewScene.self
        return configuration
    }
}

final class PreviewScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        #if targetEnvironment(simulator)
        AgentLink.install()
        #endif
        let window = ExactWindow(windowScene: scene)
        let preview = PreviewController()
        preview.invitation = options.urlContexts.first?.url
        window.rootViewController = preview
        window.makeKeyAndVisible()
        self.window = window
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        guard let preview = window?.rootViewController as? PreviewController, let url = contexts.first?.url else { return }
        preview.openInvitation(url)
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        (window?.rootViewController as? PreviewController)?.host.close()
        window = nil
    }
}

final class PreviewController: UIViewController {
    let host = PreviewHost()
    private let banner = UILabel()
    private var appeared = false
    var invitation: URL?
    override var canBecomeFirstResponder: Bool { true }
    override var keyCommands: [UIKeyCommand]? {
        [UIKeyCommand(input: "d", modifierFlags: .command, action: #selector(developer)),
         UIKeyCommand(input: "r", modifierFlags: .command, action: #selector(reload))]
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let tap = UITapGestureRecognizer(target: self, action: #selector(developer))
        tap.numberOfTouchesRequired = 3
        view.addGestureRecognizer(tap)
        host.statusChanged = { [weak self] value in self?.status(value) }
    }

    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        if motion == .motionShake { developer() } else { super.motionEnded(motion, with: event) }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        becomeFirstResponder()
        guard !appeared else { return }
        appeared = true
        #if targetEnvironment(simulator)
        if let id = ProcessInfo.processInfo.environment["VX_GO_TICKET"] {
            do { try automaticPair(id) } catch { home(); showFailure(error.localizedDescription) }
            return
        }
        if ExactEnv.agentMode { select(.todos); startAgent(); return }
        #endif
        home()
        if let invitation { self.invitation = nil; openInvitation(invitation) }
    }

    private func status(_ value: String) {
        banner.removeFromSuperview()
        guard value == "Compile error" || value == "Reconnecting" || (host.project != nil && host.session == nil) else { return }
        banner.text = value == "Compile error" ? "Build failed. Check the Nx terminal and save again." : value
        banner.textColor = value == "Compile error" ? .systemRed : .secondaryLabel
        banner.numberOfLines = 0
        banner.backgroundColor = .secondarySystemBackground
        banner.textAlignment = .center
        banner.font = .preferredFont(forTextStyle: .callout)
        banner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(banner)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([banner.topAnchor.constraint(equalTo: safe.topAnchor),
                                     banner.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
                                     banner.trailingAnchor.constraint(equalTo: safe.trailingAnchor)])
    }

    private func replace(_ content: UIView) {
        view.endEditing(true)
        view.subviews.forEach { $0.removeFromSuperview() }
        content.frame = view.bounds
        content.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(content)
        becomeFirstResponder()
    }

    private func display(_ preview: ExactView) {
        replace(preview)
        status(host.status)
        #if targetEnvironment(simulator)
        if ExactEnv.agentMode && events == nil && ProcessInfo.processInfo.environment["VX_GO_TICKET"] != nil {
            startAgent()
        }
        #endif
    }
    private func home() {
        host.close()
        let scroll = UIScrollView()
        replace(scroll)
        let stack = UIStackView()
        stack.axis = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(stack)
        let frame = scroll.frameLayoutGuide
        let content = scroll.contentLayoutGuide
        let width = stack.widthAnchor.constraint(equalTo: frame.widthAnchor, constant: -40)
        width.priority = .defaultHigh
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: content.topAnchor, constant: 24),
            stack.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -24),
            content.widthAnchor.constraint(equalTo: frame.widthAnchor),
            stack.centerXAnchor.constraint(equalTo: frame.centerXAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 540), width
        ])
        func label(_ text: String, _ style: UIFont.TextStyle) {
            let label = UILabel()
            label.font = .preferredFont(forTextStyle: style)
            label.adjustsFontForContentSizeCategory = true
            label.text = text
            label.numberOfLines = 0
            if style == .footnote { label.textColor = .secondaryLabel }
            else { label.accessibilityTraits = .header }
            stack.addArrangedSubview(label)
        }
        func button(_ title: String, filled: Bool = false, action: @escaping () -> Void) {
            var config: UIButton.Configuration = filled ? .filled() : .tinted()
            config.title = title
            config.buttonSize = .large
            let button = UIButton(configuration: config, primaryAction: UIAction { _ in action() })
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            stack.addArrangedSubview(button)
        }
        label("Native Go", .largeTitle)
        button("Pair a project", filled: true) { [weak self] in self?.showPairDialog(nil) }
        if !host.recent.items.isEmpty {
            label("Recent projects", .headline)
            for p in host.recent.items {
                button(p.title + (p.bundled ? "" : " · Pair")) { [weak self] in
                    if p.bundled { self?.select(p) } else { self?.showPairDialog(nil, expected: p) }
                }
            }
            button("Clear Recent Projects") { [weak self] in self?.host.recent.clear(); self?.home() }
        }
        label("Offline examples", .headline)
        for p in Project.allCases { button(p.title) { [weak self] in self?.select(p) } }
        label("Tap with three fingers, shake or press ⌘D for developer controls.", .footnote)
    }

    private func select(_ project: Project) {
        guard host.project != project || host.live != nil else { return }
        do { display(try host.select(project, size: view.bounds.size)) }
        catch { if host.session == nil { home() }; showFailure(error.localizedDescription) }
    }

    private func disconnect() {
        guard let project = host.project else { return }
        if project.bundled { host.close(); select(project) } else { home() }
    }

    @objc private func reload() {
        guard host.session != nil else { return }
        do { display(try host.reload(size: view.bounds.size)) }
        catch { showFailure(error.localizedDescription) }
    }

    @objc private func developer() {
        guard presentedViewController == nil, let project = host.project else { return }
        let actions = UIAlertController(title: project.title, message: host.status, preferredStyle: .actionSheet)
        func add(_ name: String, _ run: @escaping (PreviewController) -> Void) {
            actions.addAction(UIAlertAction(title: name, style: .default) { [weak self] _ in
                if let self { run(self) }
            })
        }
        if host.session != nil { add("Reload") { $0.reload() } }
        if let live = host.live {
            add(live.paused ? "Resume Live Refresh" : "Pause Live Refresh") { $0.host.live?.paused.toggle() }
            add("Session Log") { owner in
                let alert = UIAlertController(title: project.title, message: owner.host.events.joined(separator: "\n"), preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "Done", style: .default))
                owner.present(alert, animated: true)
            }
            add("Disconnect") { $0.disconnect() }
        } else {
            add("Pair Project") { $0.showPairDialog(nil) }
        }
        add("Go Home") { $0.home() }
        actions.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        actions.popoverPresentationController?.sourceView = view
        actions.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(actions, animated: true)
    }

    private func pair(_ ticket: Pairing) throws {
        host.close()
        replace(UIView())
        if ticket.project.bundled { select(ticket.project) }
        try host.pair(ticket, size: { [weak self] in self?.view.bounds.size ?? .zero },
                      display: { [weak self] in self?.display($0) }) { [weak self] reason in
            self?.disconnect()
            self?.showFailure(reason)
        }
    }

    func openInvitation(_ url: URL) {
        if Pairing.project(for: url) != nil {
            showPairDialog(url)
            return
        }
        #if !targetEnvironment(simulator)
        guard presentedViewController == nil, let run = UUID(uuidString: url.lastPathComponent),
              url.absoluteString == "vxnativego://verify/" + run.uuidString.lowercased() else { return }
        let prompt = UIAlertController(title: "Check project switching?",
            message: "This resets the bundled preview. Test Todos, switch to Inventory, then return to Todos. You can share a report with the app build, OS, process ID and session counts. It contains no tasks or pairing codes.",
            preferredStyle: .alert)
        prompt.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        prompt.addAction(UIAlertAction(title: "Start check", style: .default) { [weak self] _ in
            guard let self else { return }
            do {
                try self.host.beginSwitchCheck(run) { [weak self] file in
                    DispatchQueue.main.async { [weak self] in self?.shareCheck(file) }
                }
                self.select(.todos)
            } catch { self.showFailure(error.localizedDescription) }
        })
        present(prompt, animated: true)
        #endif
    }

    #if !targetEnvironment(simulator)
    private func shareCheck(_ file: URL) {
        guard presentedViewController == nil, host.live == nil, host.project == .todos else {
            try? FileManager.default.removeItem(at: file)
            return
        }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = view.bounds
        share.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: file)
        }
        present(share, animated: true)
    }
    #endif

    func showPairDialog(_ url: URL?, expected: Project? = nil) {
        guard presentedViewController == nil else { return }
        let project = expected ?? url.flatMap(Pairing.project(for:))
        let prompt = UIAlertController(title: "Pair with " + (project?.title ?? "a project"),
            message: "Paste the private code for this preview.", preferredStyle: .alert)
        prompt.addTextField { input in
            input.isSecureTextEntry = true
            input.autocapitalizationType = .none
            input.autocorrectionType = .no
        }
        prompt.addAction(UIAlertAction(title: "Pair", style: .default) { [weak self, weak prompt] _ in
            guard let self, let field = prompt?.textFields?.first else { return }
            defer { field.text = nil }
            do {
                let ticket = try Pairing(field.text ?? "", invitation: url)
                guard project == nil || ticket.project == project else { throw PreviewError.incompatible("Wrong project.") }
                try self.pair(ticket)
            } catch { self.showFailure(error.localizedDescription) }
        })
        prompt.addAction(UIAlertAction(title:"Cancel", style:.cancel))
        present(prompt, animated: true)
    }

    private func showFailure(_ message: String) {
        let alert = UIAlertController(title: "Preview unavailable", message:message, preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"OK", style:.default))
        present(alert,animated:true)
    }

    #if targetEnvironment(simulator)
    // Only a simulator launched by the trusted lab may consume a ticket from its own data container.
    private func automaticPair(_ id: String) throws {
        guard ExactEnv.agentMode, let uuid = UUID(uuidString: id), uuid.uuidString.lowercased() == id else {
            throw PreviewError.incompatible("Invalid simulator invitation.")
        }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("vx-go-" + id)
        let fd = open(file.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        guard fd >= 0 else { throw PreviewError.incompatible("Simulator invitation expired.") }
        let input = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        var info = stat()
        guard unlink(file.path) == 0, fstat(fd, &info) == 0, info.st_uid == getuid(),
              info.st_mode & S_IFMT == S_IFREG, info.st_mode & 0o077 == 0, info.st_size <= 256,
              let data = try input.read(upToCount: 257), Int64(data.count) == info.st_size else {
            throw PreviewError.incompatible("Invalid simulator invitation file.")
        }
        try pair(Pairing(String(decoding: data, as: UTF8.self)))
    }

    private var events: DispatchSourceTimer?
    private func startAgent() {
        guard let session = host.session,
              let path = ProcessInfo.processInfo.environment["VX_GO_SELECTOR"] else { return }
        AgentLink.startSocket(ready: ["ready": true, "pid": Int(getpid())], sessions: [("preview", session)])
        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now(), repeating: .milliseconds(75))
        var last: Data?
        timer.setEventHandler { [weak self] in
            guard let self, let data = FileManager.default.contents(atPath: path),
                  data != last, data.count == 2, let index = data.last else { return }
            last = data
            guard Project.allCases.indices.contains(Int(index)) else {
                AgentLink.reply(["error": "Unknown preview"])
                return
            }
            self.select(Project.allCases[Int(index)])
            AgentLink.reply(["project": self.host.project?.rawValue ?? "", "sequence": self.host.sequence,
                             "sessions": ExactApp.shared.sessions.count, "pid": Int(getpid())])
        }
        events = timer
        timer.resume()
    }
    #endif
}
#endif
