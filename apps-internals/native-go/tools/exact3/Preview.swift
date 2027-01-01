// Vezham Native Go. Compiled only into the private development host.
import CryptoKit

// The trusted Mac launcher freezes additional names for this process.
// No incoming packet or URL can register a project.
private let macPreviewProjects: Set<String> = {
  let pilots: Set<String> = ["todos", "notes"]
  guard let raw = ProcessInfo.processInfo.environment["VX_MAC_PREVIEW_PROJECTS"] else {
    return pilots
  }
  guard raw.utf8.count <= 8_448,
    let names = try? JSONDecoder().decode([String].self, from: Data(raw.utf8)),
    names.count <= 128, Set(names).count == names.count,
    names.allSatisfy({ name in
      name.utf8.count <= 63 &&
        !["todos", "notes", "inventory", "constructor", "prototype", "compiled", "quit", "retry"].contains(name) &&
        !name.hasSuffix("-native") &&
        name.range(of: #"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\z"#, options: .regularExpression) != nil
    })
  else { return pilots }
  return pilots.union(names)
}()

private struct PreviewInput: Decodable {
  let version: Int
  let engine: String
  let project: String
  let generation: Int
  let plan: Data
  let ibc: Data
  let sites: Data

  func checkedPlan() -> Data? {
    guard sites.count >= 69, sites.starts(with: [88, 83, 84, 1]),
      sites.suffix(32).elementsEqual(SHA256.hash(data: sites.dropLast(32)))
    else { return nil }
    if plan.starts(with: "EXACTZ1\0".utf8) {
      guard plan.count > 16,
        plan.withUnsafeBytes({ UInt64(littleEndian: $0.loadUnaligned(fromByteOffset: 8, as: UInt64.self)) }) <= 4_194_304
      else { return nil }
    }
    return withDecodedPlanBytes(plan) { bytes in
      let decoded = Data(buffer: bytes)
      return sites[4..<36].elementsEqual(SHA256.hash(data: decoded)) ? decoded : nil
    }
  }
}

extension MacControlServer {
  private func readPreview() -> Data? {
    let fd = open(socketPath + ".preview", O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
    guard fd >= 0 else { return nil }
    let file = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
    defer { try? file.close() }
    var info = stat()
    guard fstat(fd, &info) == 0, info.st_uid == geteuid(),
      info.st_mode & S_IFMT == S_IFREG, info.st_mode & 0o077 == 0,
      info.st_size > 0, info.st_size <= 4_194_304,
      let data = try? file.read(upToCount: Int(info.st_size) + 1),
      data.count == info.st_size else { return nil }
    return data
  }

  @MainActor fileprivate func previewStatus(_ view: SessionView) -> [String: Any] {
    guard let window = view.window as? ExactWindow, window.sessionView === view,
      view.controlServerStorage === self, view.session != nil,
      view.isPrimaryWindow, Bundle.main.bundleIdentifier == "app.vezham.native.go.exact3"
    else { return Self.failure("Preview inactive") }
    if !previewStarted {
      previewWindow = window
      previewStarted = true
    }
    guard window === previewWindow else { return Self.failure("Preview window changed") }
    return ["ok": true, "pid": Int(getpid()), "generation": previewGeneration, "host": previewID]
  }

  @MainActor fileprivate func preview(_ old: SessionView, _ cmd: [String: Any]) -> [String: Any] {
    guard let app = NSApp.delegate as? ExactMacAppDelegate,
      let window = old.window as? ExactWindow,
      window === previewWindow, window.sessionView === old, old.controlServerStorage === self,
      old.session != nil, old.isPrimaryWindow, trace == nil,
      let data = readPreview(),
      let digest = cmd["digest"] as? String,
      SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == digest,
      let next = try? JSONDecoder().decode(PreviewInput.self, from: data),
      next.version == 3, next.engine == "55ff8f57f04f6047f1d2c2ddbf90c2621808eca9",
      next.project == (cmd["project"] as? String),
      macPreviewProjects.contains(next.project), next.generation == previewGeneration + 1,
      !next.ibc.isEmpty, let plan = next.checkedPlan(), let handle = createMacExactApp(plan)
    else { return Self.failure("Incompatible preview") }

    let candidate = SessionView(planData: plan, startURL: "/", frame: old.bounds,
      appHandle: handle, sessionId: 1, isPrimary: true, rooted: true)
    candidate.autoresizingMask = [.width, .height]
    let previous = app.macDeliveryIbc
    app.pinBytecode(next.ibc)
    // Prepare the next session offscreen. Keep the old view and worker until it can render.
    candidate.vxSites = next.sites
    candidate.preparingPreview = true
    candidate.controlServerStorage = self
    if startMacCalls(candidate, plan) { candidate.bootIfNeeded() }
    candidate.preparingPreview = false
    guard candidate.session != nil, !candidate.previewRefused, candidate.snapshot != nil else {
      candidate.controlServerStorage = nil
      if let previous { app.pinBytecode(previous) }
      candidate.teardownForTermination()
      destroyMacExactApp(handle)
      return Self.failure("Cannot prepare preview")
    }
    window.makeFirstResponder(nil)
    old.controlServerStorage = nil
    old.teardownForTermination()
    let discarded = app.appHandle
    app.appHandle = handle
    app.planData = plan
    app.replacePrimarySession(candidate)
    host = candidate
    placeMacPage(window, candidate)
    window.sessionView = candidate
    window.initialFirstResponder = candidate
    registerAppWindow(app, window, sessionId: 1)
    installMacWorkspace(window, candidate)
    if let discarded { destroyMacExactApp(discarded) }
    window.layoutIfNeeded()
    publishWindowPage(candidate)
    previewGeneration = next.generation
    return ["ok": true, "pid": Int(getpid()), "project": next.project, "generation": previewGeneration,
      "digest": digest, "host": previewID, "retired": old.session == nil]
  }
}
