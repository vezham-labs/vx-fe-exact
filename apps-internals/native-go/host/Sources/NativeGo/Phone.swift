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
        window.rootViewController = PreviewController()
        window.makeKeyAndVisible()
        self.window = window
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

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        picker.accessibilityLabel = "Preview project"
        picker.addTarget(self, action: #selector(selectProject), for: .valueChanged)
        picker.selectedSegmentIndex = 0
        let safe = view.safeAreaLayoutGuide
        for child in [picker, pane] {
            child.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(child)
        }
        NSLayoutConstraint.activate([
            picker.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
            picker.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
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
            let alert = UIAlertController(title: "Preview unavailable", message: error.localizedDescription, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            present(alert, animated: true)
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
