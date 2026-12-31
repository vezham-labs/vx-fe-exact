import XCTest

// vx-bot/NOTE: The driver owns launch and revocation for the isolated lab app.
final class Observe: XCTestCase {
  @MainActor private func active() -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "app.vezham.crm.exact3.lab")
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 7))
    see(app, "CRM notes")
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

  @MainActor private func frame(_ app: XCUIApplication, _ key: String, _ label: String) {
    let window = app.windows.firstMatch.frame
    let control = item(app, key, label)
    XCTAssertTrue(control.waitForExistence(timeout: 8), label)
    XCTAssertGreaterThan(control.frame.width, 0)
    XCTAssertTrue(window.insetBy(dx: -2, dy: -2).contains(control.frame))
    print("VX_NOTE_WIDTH " + String(Int(window.width)))
  }

  @MainActor func testDraft() {
    let app = active()
    see(app, "Revision 0")
    type(app, "draft", "New note", "Send quote")
    press(app, "save", "Save offline")
    see(app, "Send quote")
    frame(app, "sync", "Sync")
  }

  @MainActor func testConflict() {
    let app = active()
    see(app, "Send quote")
    press(app, "sync", "Sync")
    see(app, "Staff edit")
    see(app, "Use remote")
    frame(app, "mine", "Keep mine")
  }

  @MainActor func testCommit() {
    let app = active()
    see(app, "Staff edit")
    press(app, "mine", "Keep mine")
    press(app, "sync", "Sync")
    see(app, "Revision 2")
    see(app, "Send quote")
    frame(app, "draft", "New note")
  }

  @MainActor func testReader() {
    let app = active()
    see(app, "Revision 2")
    see(app, "Send quote")
    frame(app, "reader", "Read only")
    XCTAssertFalse(item(app, "save", "Save offline").exists)
    XCTAssertFalse(item(app, "draft", "New note").exists)
  }
}
