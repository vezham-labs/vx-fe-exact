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
    private let picker = UISegmentedControl(items: Project.allCases.map(\.title))
    private let pane = UIView()
    private let pairing = UIButton(type: .system)
    var invitation: URL?

    @objc private func pairTapped() {
        if host.live != nil { resetPreview(); return }
        showPairDialog(nil)
    }

    private func resetPreview() {
        host.close()
        selectProject()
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
                self.picker.selectedSegmentIndex = 0
                self.selectProject()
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
        share.popoverPresentationController?.sourceView = picker
        share.popoverPresentationController?.sourceRect = picker.bounds
        share.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: file)
        }
        present(share, animated: true)
    }
    #endif

    func showPairDialog(_ url: URL?) {
        guard presentedViewController == nil else { return }
        let project = url.flatMap(Pairing.project(for:)) ?? host.project ?? .todos
        let prompt = UIAlertController(title: "Pair with " + project.title,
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
                guard let index = Project.allCases.firstIndex(of: ticket.project) else { return }
                self.picker.selectedSegmentIndex = index
                self.resetPreview()
                try self.host.pair(ticket) { [weak self] reason in
                    self?.resetPreview()
                    self?.showFailure(reason)
                }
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

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        picker.accessibilityLabel = "Preview project"
        picker.addTarget(self, action: #selector(selectProject), for: .valueChanged)
        picker.selectedSegmentIndex = 0
        let safe = view.safeAreaLayoutGuide
        pairing.setTitle("Pair", for:.normal)
        pairing.addTarget(self, action:#selector(pairTapped), for:.touchUpInside)
        host.statusChanged = { [weak self] status in
            self?.pairing.setTitle(status == "Bundled" ? "Pair" : status, for:.normal)
            self?.pairing.accessibilityHint = status == "Bundled" ? "Connect a workspace" : "Disconnect preview"
        }
        for child in [picker, pane, pairing] {
            child.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(child)
        }
        NSLayoutConstraint.activate([
            picker.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
            picker.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16),
            pairing.leadingAnchor.constraint(greaterThanOrEqualTo: picker.trailingAnchor, constant: 8),
            pairing.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
            pairing.centerYAnchor.constraint(equalTo: picker.centerYAnchor),
            pairing.heightAnchor.constraint(greaterThanOrEqualToConstant:44),
            picker.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -32),
            pane.topAnchor.constraint(equalTo: picker.bottomAnchor, constant: 8),
            pane.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            pane.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            pane.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard host.session == nil else { return }
        selectProject()
        if let invitation { self.invitation = nil; openInvitation(invitation) }
        #if targetEnvironment(simulator)
        if ExactEnv.agentMode { startAgent() }
        #endif
    }

    @objc private func selectProject() {
        let project = Project.allCases[picker.selectedSegmentIndex]
        guard host.project != project else { return }
        view.endEditing(true)
        do {
            let preview = try host.select(project, size: pane.bounds.size)
            pane.subviews.forEach { $0.removeFromSuperview() }
            preview.frame = pane.bounds
            preview.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            pane.addSubview(preview)
        } catch {
            picker.selectedSegmentIndex = Project.allCases.firstIndex { $0 == host.project } ?? UISegmentedControl.noSegment
            if host.session == nil { pane.subviews.forEach { $0.removeFromSuperview() } }
            showFailure(error.localizedDescription)
        }
    }

    #if targetEnvironment(simulator)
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
            self.picker.selectedSegmentIndex = Int(index)
            self.picker.sendActions(for: .valueChanged)
            AgentLink.reply(["project": self.host.project?.rawValue ?? "", "sequence": self.host.sequence,
                             "sessions": ExactApp.shared.sessions.count, "pid": Int(getpid())])
        }
        events = timer
        timer.resume()
    }
    #endif
}
#endif
