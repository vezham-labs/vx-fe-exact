#if RESIDENT && targetEnvironment(simulator)
  import CryptoKit

  // The simulator driver passes a new key on launch. No transport or file watcher runs by default.
  final class VxAssets: @unchecked Sendable {
    static let shared = VxAssets()
    private let lock = NSLock()
    private var value: (plan: Data, ibc: Data, sites: Data)?
    func read() -> (plan: Data, ibc: Data, sites: Data)? { lock.withLock { value } }
    func store(_ next: (plan: Data, ibc: Data, sites: Data)?) { lock.withLock { value = next } }
  }

  struct VxRequest: Decodable {
    let nonce: String
    let digest: String
    let payload: Data
    let auth: Data

    struct Packet: Decodable {
      let version: Int
      let engine: String
      let target: String
      let project: String
      let session: String
      let generation: Int
      let plan: Data
      let ibc: Data
      let sites: Data
    }

    static func catalog(_ raw: String) -> Set<String>? {
      guard raw.utf8.count <= 8192 else { return nil }
      let entries = raw.split(separator: ",", omittingEmptySubsequences: false).map(String.init)
      guard (1...128).contains(entries.count), Set(entries).count == entries.count,
        entries.allSatisfy({ name in
          name.utf8.count <= 63 && !name.hasSuffix("-native")
            && !["inventory", "constructor", "prototype", "compiled", "quit", "retry"].contains(name)
            && name.wholeMatch(of: #/[a-z][a-z0-9]*(?:-[a-z0-9]+)*/#) != nil
        }) else { return nil }
      return Set(entries)
    }

    func verify(_ key: SymmetricKey, _ session: String, _ generation: Int,
                _ allowed: Set<String>) -> Packet? {
      guard UUID(uuidString: nonce) != nil, digest.utf8.count == 64,
        (64...49152).contains(payload.count),
        HMAC<SHA256>.isValidAuthenticationCode(
          auth, authenticating: Data((nonce + ":" + digest + ":").utf8) + payload, using: key),
        SHA256.hash(data: payload).map({ String(format: "%02x", $0) }).joined() == digest,
        let fields = try? JSONSerialization.jsonObject(with: payload) as? [String: Any],
        fields.count == 9,
        let item = try? JSONDecoder().decode(Packet.self, from: payload),
        item.version == 3, item.target == "aarch64-apple-ios-sim",
        item.engine == "c4ad19469dad4a860ec2389223e894a86c683187",
        allowed.contains(item.project),
        item.session == session, item.generation == generation + 1,
        (32...32768).contains(item.plan.count), item.plan.starts(with: "EXPL".utf8),
        (32...32768).contains(item.ibc.count), item.ibc.starts(with: "IBC0".utf8),
        (69...32768).contains(item.sites.count), item.sites.starts(with: [88, 83, 84, 1]),
        item.sites[4..<36].elementsEqual(SHA256.hash(data: item.plan)),
        item.sites.suffix(32).elementsEqual(SHA256.hash(data: item.sites.dropLast(32)))
      else { return nil }
      return item
    }
  }

  @MainActor
  final class VxIosPreview {
    private weak var window: UIWindow?
    private let key: SymmetricKey
    private let projects: Set<String>
    private let session = UUID().uuidString.lowercased()
    private var generation = 0
    private var project = "notes"
    private var digest = ""
    private var running = true
    private let dir = FileManager.default.temporaryDirectory

    init?(_ window: UIWindow) {
      guard Bundle.main.bundleIdentifier == "app.vezham.native.go.exact3",
        let allowed = VxRequest.catalog(ProcessInfo.processInfo.environment["VX_GO_PROJECTS"] ?? "todos,notes"),
        allowed.contains("notes"),
        let value = ProcessInfo.processInfo.environment["VX_GO_LAUNCH_KEY"],
        let bytes = Data(base64Encoded: value), bytes.count == 32
      else { return nil }
      self.projects = allowed
      self.window = window
      self.key = SymmetricKey(data: bytes)
      waitForMount()
    }

    func close() {
      running = false
      VxAssets.shared.store(nil)
    }

    private func mounted(_ controller: ScreenController) -> Bool {
      guard let view = controller.soleSession else { return false }
      return view.session != nil && view.failure == nil && view.window === window
    }

    private func waitForMount() {
      guard running, let window else { return }
      if let screen = window.rootViewController as? ScreenController, mounted(screen) {
        publish("", "ready")
        poll()
      } else {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in self?.waitForMount()
        }
      }
    }

    private func publish(_ nonce: String, _ state: String) {
      let status: [String: Any] = [
        "version": 3, "pid": ProcessInfo.processInfo.processIdentifier,
        "session": session, "generation": generation, "project": project, "digest": digest,
        "state": state,
      ]
      guard
        let data = try? JSONSerialization.data(withJSONObject: ["nonce": nonce, "status": status])
      else { return }
      try? data.write(to: dir.appendingPathComponent("vx-response.json"), options: .atomic)
    }

    private func read(_ url: URL) -> VxRequest? {
      let fd = open(url.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
      guard fd >= 0 else { return nil }
      defer { Darwin.close(fd) }
      var info = stat()
      guard fstat(fd, &info) == 0, info.st_uid == geteuid(), info.st_nlink == 1,
        info.st_mode & S_IFMT == S_IFREG, info.st_mode & 0o077 == 0,
        info.st_size > 0, info.st_size <= 67000,
        let data = try? FileHandle(fileDescriptor: fd, closeOnDealloc: false).read(
          upToCount: Int(info.st_size)),
        data.count == info.st_size
      else { return nil }
      return try? JSONDecoder().decode(VxRequest.self, from: data)
    }

    // Only the dedicated simulator run opts in. Record geometry alone when
    // it changes so XCTest can distinguish system insets from app padding.
    private let measureLayout = ProcessInfo.processInfo.environment["VX_GO_DUO_LAYOUT"] == "1"
    private var lastLayout = [String: Int]()
    private func recordLayout() {
      guard generation == 1, let window,
        let screen = window.rootViewController as? ScreenController,
        let view = screen.soleSession, view.window === window
      else { return }
      let area = window.safeAreaLayoutGuide.layoutFrame
      let content = view.convert(view.contentRect, to: window)
      let sample = [
        "width": Int(window.bounds.width.rounded()), "height": Int(window.bounds.height.rounded()),
        "safeLeft": Int(area.minX.rounded()),
        "safeRight": Int((window.bounds.maxX - area.maxX).rounded()),
        "contentLeft": Int(content.minX.rounded()),
        "contentRight": Int((window.bounds.maxX - content.maxX).rounded()),
        "viewport": Int(view.viewport.width.rounded()),
        "pid": Int(ProcessInfo.processInfo.processIdentifier), "generation": generation,
      ]
      guard sample != lastLayout, let data = try? JSONEncoder().encode(sample) else { return }
      do {
        try data.write(to: dir.appendingPathComponent("vx-layout.json"), options: .atomic)
        lastLayout = sample
      } catch { return }
    }

    private func poll() {
      guard running, window != nil else { return }
      defer {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in self?.poll() }
      }
      if measureLayout { recordLayout() }
      let url = dir.appendingPathComponent("vx-request.json")
      guard FileManager.default.fileExists(atPath: url.path) else { return }
      let request = read(url)
      do { try FileManager.default.removeItem(at: url) } catch { return }
      guard let request else { return }
      guard let item = request.verify(key, session, generation, projects), mount(item) else {
        publish(request.nonce, "rejected")
        return
      }
      project = item.project
      generation = item.generation
      digest = request.digest
      publish(request.nonce, "ready")
    }

    private func mount(_ item: VxRequest.Packet) -> Bool {
      guard let window, let scene = window.windowScene,
        UIApplication.shared.connectedScenes.count == 1,
        let old = window.rootViewController as? ScreenController, mounted(old)
      else { return false }
      window.endEditing(true)
      let prior = VxAssets.shared.read()
      VxAssets.shared.store((item.plan, item.ibc, item.sites))
      let next = makeWindowScreen(scene)
      next.isPrimaryScene = true
      prepareAppTransport(next)
      observeWallClock(next)
      hearPads(next)
      window.rootViewController = next
      window.layoutIfNeeded()
      next.view.setNeedsLayout()
      next.view.layoutIfNeeded()
      guard mounted(next) else {
        next.sessions.forEach { $0.dispose() }
        VxAssets.shared.store(prior)
        window.rootViewController = old
        return false
      }
      old.sessions.forEach { $0.dispose() }
      return true
    }
  }
#endif
