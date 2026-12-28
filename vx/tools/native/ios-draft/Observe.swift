import XCTest

// Simulator-only XCTest. The lab driver owns the app process and disposable store.
final class Observe: XCTestCase {
  private let notesID = "app.vezham.notes.exact3"
  private let tasksID = "app.vezham.todos.exact3.connected"
  @MainActor private func active(_ id: String) -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: id)
    XCTAssertTrue(
      [.runningForeground, .runningBackground, .runningBackgroundSuspended].contains(app.state))
    app.activate()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
    return app
  }
  @MainActor private func element(_ app: XCUIApplication, _ key: String, _ label: String)
    -> XCUIElement
  {
    let predicate = NSPredicate(format: "identifier == %@ OR label == %@", key, label)
    return app.descendants(matching: .any).matching(predicate).firstMatch
  }
  @MainActor private func press(_ app: XCUIApplication, _ key: String, _ label: String) {
    let button = element(app, key, label)
    XCTAssertTrue(button.waitForExistence(timeout: 5), key)
    let done = XCTNSPredicateExpectation(
      predicate: NSPredicate(format: "enabled == true AND hittable == true"), object: button)
    XCTAssertEqual(XCTWaiter.wait(for: [done], timeout: 6), .completed, key)
    button.tap()
  }
  @MainActor private func see(_ app: XCUIApplication, _ label: String) {
    XCTAssertTrue(app.staticTexts[label].firstMatch.waitForExistence(timeout: 7), label)
  }
  @MainActor private func showDraft(_ notes: Bool) {
    let app = active(notes ? notesID : tasksID)
    if notes {
      press(app, "new", "New note")
      see(app, "New note")
    } else {
      press(app, "alice-north", "Alice · North")
      see(app, "Local workspace")
    }
    let field =
      notes
      ? app.textFields.matching(
        NSPredicate(
          format: "identifier == 'title' OR label == 'Title' OR placeholderValue == 'Title'")
      ).firstMatch : app.textFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    field.typeText("Vezham draft")
    let action = notes ? element(app, "save", "Save") : element(app, "add", "Add")
    XCTAssertTrue(action.waitForExistence(timeout: 5))
    XCTAssertTrue(action.isEnabled)
    XCTAssertEqual(field.value as? String, "Vezham draft")
    let frame = app.windows.firstMatch.frame
    let split =
      app.searchFields.count > 0 || element(app, "search", "Search notes").exists
      || app.buttons["All notes"].firstMatch.exists
    XCTAssertTrue(frame.width > 0 && frame.height > 0)
    XCTAssertTrue(frame.intersects(field.frame))
    XCTAssertTrue(frame.intersects(action.frame))
    if notes { XCTAssertEqual(split, frame.width >= 620) }
    print("VX_DRAFT width=\(Int(frame.width)) height=\(Int(frame.height)) split=\(split)")
  }
  @MainActor func testBeginNotes() { showDraft(true) }
  @MainActor func testBeginTodos() { showDraft(false) }
}
