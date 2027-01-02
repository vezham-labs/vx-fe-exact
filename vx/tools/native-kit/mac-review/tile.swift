import AppKit
import ApplicationServices

struct ReviewError: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

struct Layout {
    let display: CGDirectDisplayID
    let left: CGRect
    let right: CGRect

    // vx-bot/NOTE: AX uses a top-left origin. Map the safe AppKit frame relative to its own screen, even above the main monitor.
    init(display: CGDirectDisplayID, bounds: CGRect, screen: CGRect, visible: CGRect) {
        self.display = display
        let x = bounds.minX + visible.minX - screen.minX
        let y = bounds.minY + screen.maxY - visible.maxY
        let half = floor(visible.width / 2)
        left = CGRect(x: x, y: y, width: half, height: visible.height)
        right = CGRect(x: x + half, y: y, width: visible.width - half, height: visible.height)
    }

    static func builtIn() throws -> Layout {
        for screen in NSScreen.screens {
            guard let n = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
            else { continue }
            let id = n.uint32Value
            if CGDisplayIsBuiltin(id) != 0 && CGDisplayIsActive(id) != 0 {
                return Layout(
                    display: id, bounds: CGDisplayBounds(id), screen: screen.frame,
                    visible: screen.visibleFrame)
            }
        }
        throw ReviewError("No active built-in display. Open the laptop lid and enable the internal display.")
    }

    func matches(_ web: CGRect, _ native: CGRect) -> Bool {
        // vx-bot/NOTE: The Dock can change the available bottom edge by a few points during launch.
        func near(_ a: CGRect, _ b: CGRect) -> Bool {
            abs(a.minX - b.minX) <= 2 && abs(a.maxX - b.maxX) <= 2 && abs(a.minY - b.minY) <= 2
                && abs(a.maxY - b.maxY) <= 4
        }
        return near(web, left) && near(native, right) && web.maxX <= native.minX
    }
}

typealias Element = AXUIElement
func get(_ element: Element, _ name: String) -> CFTypeRef? {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &result) == .success else { return nil }
    return result
}
func elements(_ element: Element, _ name: String) -> [Element] {
    get(element, name) as? [Element] ?? []
}
func windows(_ app: NSRunningApplication) -> [Element] {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(root, 1.5)
    let all = elements(root, kAXWindowsAttribute)
    let standard = all.filter { get($0, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole }
    // vx-bot/NOTE: AppKit can still expose the main window while AXWindows is empty.
    if standard.isEmpty, let main = get(root, kAXMainWindowAttribute),
        CFGetTypeID(main) == AXUIElementGetTypeID(),
        get(main as! Element, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole
    {
        return [main as! Element]
    }
    return standard
}
func frame(_ window: Element) throws -> CGRect {
    var p = CGPoint.zero
    var s = CGSize.zero
    guard let pos = get(window, kAXPositionAttribute), let size = get(window, kAXSizeAttribute),
        CFGetTypeID(pos) == AXValueGetTypeID(), CFGetTypeID(size) == AXValueGetTypeID(),
        AXValueGetValue(pos as! AXValue, .cgPoint, &p), AXValueGetValue(size as! AXValue, .cgSize, &s)
    else { throw ReviewError("Could not read the review window bounds.") }
    return CGRect(origin: p, size: s)
}
func isReview(_ window: Element, _ url: String, loaded: Bool = false) -> Bool {
    func same(_ raw: CFTypeRef?) -> Bool {
        if let u = raw as? URL { return u.absoluteString == url }
        return raw as? String == url
    }
    if !loaded && same(get(window, kAXDocumentAttribute)) { return true }
    // vx-bot/NOTE: Only check the selected page and browser chrome. Do not descend into site content or the tab list.
    var queue = [window]
    for _ in 0..<8 {
        var next = [Element]()
        for view in queue.prefix(100) {
            switch get(view, kAXRoleAttribute) as? String {
            case "AXWebArea":
                if same(get(view, "AXURL")) && (!loaded || !elements(view, kAXChildrenAttribute).isEmpty) {
                    return true
                }
            case kAXButtonRole where !loaded:
                if same(get(view, kAXValueAttribute)) { return true }
                if get(view, kAXSelectedAttribute) as? Bool == true,
                    same(get(view, kAXTitleAttribute)) || same(get(view, kAXDescriptionAttribute))
                {
                    return true
                }
            case kAXWindowRole, kAXGroupRole, kAXSplitGroupRole, kAXScrollAreaRole, kAXToolbarRole:
                next += elements(view, kAXChildrenAttribute)
            default: break
            }
        }
        if next.isEmpty { break }
        queue = next
    }
    return false
}
func box(_ frame: CGRect) -> [Int] {
    [frame.minX, frame.minY, frame.width, frame.height].map { Int($0.rounded()) }
}

let arkID = "app.vezham.ark"
func waitFor<T>(_ seconds: Double, _ description: String, _ check: () throws -> T?) throws
    -> T
{
    let deadline = ProcessInfo.processInfo.systemUptime + seconds
    repeat {
        if let result = try check() { return result }
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.15))
    } while ProcessInfo.processInfo.systemUptime < deadline
    throw ReviewError(description)
}

func pressMenu(_ root: Element, menu: String, item: String) throws {
    guard let bar = get(root, kAXMenuBarAttribute), CFGetTypeID(bar) == AXUIElementGetTypeID(),
        let entry = elements(bar as! Element, kAXChildrenAttribute).first(where: {
            get($0, kAXTitleAttribute) as? String == menu
        }),
        let command = elements(entry, kAXChildrenAttribute).flatMap({ elements($0, kAXChildrenAttribute) })
            .first(where: { get($0, kAXTitleAttribute) as? String == item }),
        AXUIElementPerformAction(command, kAXPressAction as CFString) == .success
    else { throw ReviewError("Could not use Ark’s \(menu) → \(item).") }
    // vx-bot/NOTE: Ark can leave the menu tracking after an AX press, blocking navigation.
    AXUIElementPerformAction(entry, kAXCancelAction as CFString)
}

func confirmPage(_ window: Element, _ url: String, launch: Bool) throws {
    let retry = ProcessInfo.processInfo.systemUptime + 3
    var refreshed = false
    let _: Bool = try waitFor(
        10, "Ark has the URL but no page content. Check the selected review and refresh it."
    ) {
        if isReview(window, url, loaded: true) { return true }
        if launch && !refreshed && ProcessInfo.processInfo.systemUptime >= retry {
            var pid: pid_t = 0
            guard AXUIElementGetPid(window, &pid) == .success else { return nil }
            let root = AXUIElementCreateApplication(pid)
            guard let main = get(root, kAXMainWindowAttribute), CFEqual(main, window), isReview(window, url)
            else { return nil }
            refreshed = true
            try pressMenu(root, menu: "View", item: "Refresh the Page")
        }
        return nil
    }
}

func openArk(_ url: String) throws -> Element {
    // vx-bot/NOTE: Keep references to AX windows. Titles and indexes can change when another Ark space comes forward.
    let apps = NSRunningApplication.runningApplications(withBundleIdentifier: arkID)
    guard apps.count <= 1 else { throw ReviewError("More than one Ark process is running.") }
    var dedicated: Element?
    let original = apps.first.map(windows) ?? []
    if let ark = apps.first, !original.isEmpty {
        let root = AXUIElementCreateApplication(ark.processIdentifier)
        try pressMenu(root, menu: "File", item: "New Window")
        let created: Element = try waitFor(6, "Ark did not create a review window.") {
            let added = windows(ark).filter { w in !original.contains { CFEqual(w, $0) } }
            guard added.count <= 1 else { throw ReviewError("Multiple Ark windows opened at once.") }
            return added.first
        }
        dedicated = created
        AXUIElementPerformAction(created, kAXRaiseAction as CFString)
    }
    let open = Process()
    open.executableURL = URL(fileURLWithPath: "/usr/bin/open")
    open.arguments = ["-b", arkID, url]
    try open.run()
    open.waitUntilExit()
    guard open.terminationStatus == 0 else { throw ReviewError("Could not open the React URL in Ark.") }
    return try waitFor(15, "Could not confirm the local URL in the new Ark window.") {
        if let window = dedicated { return isReview(window, url) ? window : nil }
        let found = NSRunningApplication.runningApplications(withBundleIdentifier: arkID)
            .flatMap(windows).filter { isReview($0, url) }
        return found.count == 1 ? found[0] : nil
    }
}

func nativeWindow(_ path: String, inspect: Bool) throws -> (NSRunningApplication, Element) {
    let app: NSRunningApplication = try waitFor(10, "No process for the returned bundle path.") {
        let apps = NSWorkspace.shared.runningApplications
            .filter { $0.bundleURL?.path == path && !$0.isTerminated }
        guard apps.count <= 1 else { throw ReviewError("The same returned app was launched twice.") }
        return apps.first
    }
    if app.isHidden {
        guard !inspect else { throw ReviewError("The returned Mac app is hidden.") }
        app.unhide()
    }
    return try waitFor(
        8,
        "No standard review window for PID \(app.processIdentifier). Check the app is open on the current desktop."
    ) {
        let visible = windows(app)
        guard visible.count <= 1 else { throw ReviewError("Multiple standard windows for the returned app.") }
        guard let window = visible.first else { return nil }
        return (app, window)
    }
}

func place(_ window: Element, _ rect: CGRect) {
    var p = rect.origin
    var s = rect.size
    guard let position = AXValueCreate(.cgPoint, &p), let size = AXValueCreate(.cgSize, &s) else { return }
    AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, position)
    AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, size)
    AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, position)
}

enum Mode: String {
    case launch
    case inspect = "--inspect"
    case retile = "--retile"
}

func tile(_ path: String, _ url: String, mode: Mode) throws {
    let inspect = mode == .inspect
    let layout = try Layout.builtIn()
    guard AXIsProcessTrusted() else {
        throw ReviewError("The invoking terminal needs macOS Accessibility access.")
    }
    let (app, native) = try nativeWindow(path, inspect: inspect)
    let web: Element
    if mode != .launch {
        let all = NSRunningApplication.runningApplications(withBundleIdentifier: arkID).flatMap(windows)
        let found = all.filter { isReview($0, url) }
        guard found.count == 1 else {
            throw ReviewError(
                "Expected one Ark window on the review URL. Found \(found.count) matches among \(all.count) available."
            )
        }
        web = found[0]
    } else {
        web = try openArk(url)
    }
    func checkIdentity() throws {
        guard !app.isTerminated && app.bundleURL?.path == path && isReview(web, url) else {
            throw ReviewError("The review tab or native process changed. Stopped positioning.")
        }
    }
    if !inspect {
        try checkIdentity()
        for window in [web, native] {
            for attr in [kAXMinimizedAttribute, "AXFullScreen"] where get(window, attr) as? Bool == true {
                AXUIElementSetAttributeValue(window, attr as CFString, kCFBooleanFalse)
            }
            AXUIElementPerformAction(window, kAXRaiseAction as CFString)
        }
    }
    // vx-bot/NOTE: Allow AppKit's cross-screen resize and saved window restoration to finish. Verify through the initial resize animation.
    var stable = 0
    var pageChecked = false
    var actual = ""
    for _ in 0..<(inspect ? 2 : 20) {
        try checkIdentity()
        let a = try frame(web)
        let b = try frame(native)
        actual = "React \(box(a)), AppKit \(box(b))"
        if layout.matches(a, b) {
            stable += 1
            if stable == (inspect ? 2 : 4) {
                if !pageChecked {
                    try confirmPage(web, url, launch: mode == .launch)
                    pageChecked = true
                }
                try checkIdentity()
                let finalWeb = try frame(web)
                let finalNative = try frame(native)
                actual = "React \(box(finalWeb)), AppKit \(box(finalNative))"
                guard layout.matches(finalWeb, finalNative) else {
                    stable = 0
                    continue
                }
                print(
                    "Verified built-in display \(layout.display) in points: \(actual), PID \(app.processIdentifier)"
                )
                return
            }
        } else if !inspect {
            stable = 0
            place(web, layout.left)
            place(native, layout.right)
        }
        Thread.sleep(forTimeInterval: 0.35)
    }
    throw ReviewError(
        "Expected \(box(layout.left)) and \(box(layout.right)) on the built-in display. Read \(actual).")
}

#if REVIEW_LAYOUT_TESTS
    // vx-bot/NOTE: Exercise the real coordinate conversion without querying screens or moving windows.
    let laptop = Layout(
        display: 1,
        bounds: CGRect(x: -1512, y: -982, width: 1512, height: 982),
        screen: CGRect(x: -1512, y: 1080, width: 1512, height: 982),
        visible: CGRect(x: -1461, y: 1088, width: 1461, height: 936)
    )
    let left = CGRect(x: -1461, y: -944, width: 730, height: 936)
    let right = CGRect(x: -731, y: -944, width: 731, height: 936)
    precondition(laptop.left == left && laptop.right == right)
    precondition(laptop.matches(left, right.insetBy(dx: 0, dy: 1)))
    precondition(!laptop.matches(right, left))
    precondition(!laptop.matches(left, right.offsetBy(dx: -1, dy: 0)))
    precondition(!laptop.matches(left, right.offsetBy(dx: 0, dy: 982)))
    let main = Layout(
        display: 2,
        bounds: CGRect(x: 0, y: 0, width: 1440, height: 900),
        screen: CGRect(x: 0, y: 0, width: 1440, height: 900),
        visible: CGRect(x: 0, y: 48, width: 1440, height: 822)
    )
    precondition(box(main.left) == [0, 30, 720, 822])
    precondition(box(main.right) == [720, 30, 720, 822])
    print("Verified Mac review layouts")
#else
    do {
        let args = CommandLine.arguments
        guard (3...4).contains(args.count),
            let mode = args.count == 3 ? Mode.launch : Mode(rawValue: args[3]),
            let url = URL(string: args[2]), let port = url.port, (1...65535).contains(port),
            args[2] == "http://127.0.0.1:\(port)/"
        else {
            throw ReviewError("Expected a returned Mac bundle and the loopback review root.")
        }
        try tile(args[1], args[2], mode: mode)
    } catch {
        FileHandle.standardError.write(Data("\(error)\n".utf8))
        exit(1)
    }
#endif
