import XCTest

// Only the lab driver launches the host. All four tests use the existing session.
final class Observe: XCTestCase {
  @MainActor private func active() -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "app.vezham.native.go.exact3")
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 7))
    see(app, "Vezham CRM")
    return app
  }

  @MainActor private func item(_ app: XCUIApplication, _ key: String, _ name: String) -> XCUIElement {
    app.descendants(matching: .any).matching(NSPredicate(
      format: "identifier == %@ OR label == %@ OR label BEGINSWITH %@ OR placeholderValue == %@",
      key, name, name + ", ", name)).firstMatch
  }

  @MainActor private func see(_ app: XCUIApplication, _ name: String) {
    let control = item(app, name, name)
    XCTAssertTrue(control.waitForExistence(timeout: 5), "Expected \(name)")
  }

  @MainActor private func press(_ app: XCUIApplication, _ key: String, _ name: String) {
    let control = item(app, key, name)
    XCTAssertTrue(control.waitForExistence(timeout: 5), "Missing \(key)")
    let usable = XCTNSPredicateExpectation(
      predicate: NSPredicate(format: "enabled == true AND hittable == true"), object: control)
    XCTAssertEqual(XCTWaiter.wait(for: [usable], timeout: 5), .completed, "Cannot tap \(key)")
    control.tap()
  }

  @MainActor private func type(_ app: XCUIApplication, _ key: String, _ name: String, _ value: String) {
    let field = item(app, key, name)
    XCTAssertTrue(field.waitForExistence(timeout: 6), key)
    field.tap()
    field.typeText(value)
    XCTAssertEqual(field.value as? String, value)
  }

  @MainActor private func finish(_ app: XCUIApplication, _ phase: String, _ name: String) throws {
    see(app, "#/north/1")
    let frame = app.windows.firstMatch.frame
    let action = item(app, name, name)
    XCTAssertTrue(action.waitForExistence(timeout: 4))
    let split = item(app, "search", "Name or company").exists
    XCTAssertEqual(split, frame.width >= 800)
    let field = action.frame
    XCTAssertGreaterThan(field.width, 0)
    XCTAssertTrue(frame.insetBy(dx: -1, dy: -1).contains(field), name)
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = phase
    shot.lifetime = .keepAlways
    add(shot)
    let data: [String: Any] = ["phase": phase, "split": split, "width": Int(frame.width),
      "height": Int(frame.height), "left": Int(field.minX-frame.minX),
      "right": Int(frame.maxX-field.maxX)]
    let json = try JSONSerialization.data(withJSONObject: data, options: .sortedKeys)
    print("VX_CRM " + String(decoding: json, as: UTF8.self))
  }

  @MainActor func testDirectory() throws {
    let app = active()
    see(app, "10000 contacts")
    press(app, "next", "Next")
    press(app, "open-9", "Mira Rao 9")
    see(app, "#/north/9")
    press(app, "back", "Back")
    press(app, "previous", "Previous")
    press(app, "sort", "ID ↑")
    press(app, "open-10000", "Lina Roy 10000")
    see(app, "#/north/10000")
    press(app, "back", "Back")
    press(app, "filter", "Leads")
    see(app, "3334 contacts")
    type(app, "search", "Name or company", "Canopy")
    see(app, "667 contacts")
    press(app, "workspace", "North")
    see(app, "Viewer")
    press(app, "workspace", "South")
    see(app, "Editor")
    press(app, "open-1", "Mira Rao")
    see(app, "#/north/1")
    type(app, "draft", "New note", "Send quote")
    try finish(app, "directory", "Save offline")
  }

  @MainActor func testConflict() throws {
    let app = active()
    see(app, "#/north/1")
    XCTAssertEqual(item(app, "draft", "New note").value as? String, "Send quote")
    press(app, "save", "Save offline")
    see(app, "Send quote")
    press(app, "attach", "Attach .txt")
    see(app, "brief.txt")
    press(app, "conflict", "Test conflict")
    see(app, "Follow up on Friday")
    see(app, "Keep mine")
    try finish(app, "conflict", "Use remote")
  }

  @MainActor func testResolve() throws {
    let app = active()
    see(app, "Follow up on Friday")
    see(app, "Send quote")
    press(app, "theirs", "Use remote")
    see(app, "Save offline")
    see(app, "Follow up on Friday")
    see(app, "brief.txt")
    see(app, "Send quote")
    XCTAssertFalse(item(app, "sync", "Sync").exists)
    try finish(app, "resolved", "Save offline")
  }

  @MainActor func testReturn() throws {
    let app = active()
    see(app, "Send quote")
    see(app, "Follow up on Friday")
    press(app, "workspace", "North")
    see(app, "Viewer")
    press(app, "open-1", "Sam Lee")
    see(app, "#/south/1")
    for value in ["Send quote", "Save offline", "Follow up on Friday", "brief.txt"] {
      XCTAssertFalse(item(app, value, value).exists, value)
    }
    press(app, "workspace", "South")
    see(app, "Editor")
    press(app, "locale", "ES")
    see(app, "10000 contactos")
    press(app, "open-1", "Mira Rao")
    see(app, "Guardar")
    see(app, "Follow up on Friday")
    see(app, "Send quote")
    press(app, "locale", "EN")
    type(app, "draft", "New note", "Keep this")
    press(app, "save", "Save offline")
    see(app, "Test conflict")
    press(app, "conflict", "Test conflict")
    press(app, "mine", "Keep mine")
    see(app, "Keep this")
    see(app, "Save offline")
    XCTAssertFalse(item(app, "sync", "Sync").exists)
    see(app, "Send quote")
    try finish(app, "returned", "Save offline")
  }
}
