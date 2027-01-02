import XCTest

// Only the lab driver launches the host. All four tests use the existing session.
final class Observe: XCTestCase {
  @MainActor private func active() -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "app.vezham.native.go.exact3")
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 7))
    see(app, "Native Playground")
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
    let field = app.textFields.matching(identifier: key).firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 6), key)
    XCTAssertEqual(field.placeholderValue, name)
    XCTAssertTrue(field.isHittable)
    field.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5)).tap()
    field.typeText(value)
    XCTAssertEqual(field.value as? String, value)
    // vx-bot/NOTE: A newline sent with text can leave the Duo keyboard over Save.
    // Finish editing separately and wait for the software keyboard to leave the screen.
    let keyboard = app.keyboards.firstMatch
    let labels = ["Done", "Return", "return"] as NSArray
    let done = keyboard.descendants(matching: .any).matching(NSPredicate(
      format: "label IN %@ OR identifier IN %@", labels, labels)).firstMatch
    if keyboard.exists && done.exists && done.isHittable {
      done.tap()
    } else {
      field.typeText("\n")
    }
    XCTAssertTrue(keyboard.waitForNonExistence(timeout: 5), "Keyboard still covers the editor")
  }

  @MainActor private func finish(_ app: XCUIApplication, _ phase: String, _ name: String) throws {
    let frame = app.windows.firstMatch.frame
    let action = item(app, name, name)
    XCTAssertTrue(action.waitForExistence(timeout: 4))
    let first = item(app, "form", "Form").frame
    let last = item(app, "profile", "Account").frame
    XCTAssertGreaterThan(first.width, 0)
    XCTAssertGreaterThan(last.width, 0)
    let split = abs(first.midX - last.midX) < 4 && last.midY > first.midY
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
    print("VX_PLAYGROUND " + String(decoding: json, as: UTF8.self))
  }

  @MainActor func testEditor() throws {
    let app = active()
    see(app, "Task editor")
    press(app, "select", "Pin task")
    type(app, "title", "Add a task name", "Review notes")
    press(app, "save", "Save task")
    see(app, "Saved")
    see(app, "Pinned")
    try finish(app, "editor", "Save task")
  }

  @MainActor func testDirectory() throws {
    let app = active()
    XCTAssertEqual(item(app, "title", "Add a task name").value as? String, "Review notes")
    press(app, "people", "People")
    see(app, "3 people")
    press(app, "reverse", "A – Z")
    see(app, "Z – A")
    press(app, "person-2", "Maya Ravi")
    see(app, "Selected")
    try finish(app, "people", "Z – A")
  }

  @MainActor func testFeedback() throws {
    let app = active()
    see(app, "Selected")
    press(app, "states", "States")
    press(app, "error", "Error")
    see(app, "Could not save")
    press(app, "feedback-action", "Retry")
    see(app, "All changes are saved.")
    try finish(app, "feedback", "Start over")
  }

  @MainActor func testReturn() throws {
    let app = active()
    see(app, "All changes are saved.")
    press(app, "profile", "Account")
    press(app, "network", "Go offline")
    see(app, "Offline")
    press(app, "locale", "தமிழ்")
    see(app, "கூறுகளின் காட்சி")
    press(app, "locale", "English")
    press(app, "form", "Form")
    XCTAssertEqual(item(app, "title", "Add a task name").value as? String, "Review notes")
    see(app, "Pinned")
    press(app, "reset", "Reset")
    XCTAssertFalse(item(app, "save", "Save task").isEnabled)
    try finish(app, "returned", "Reset")
  }
}
