use framework "AppKit"
use scripting additions

on run argv
  set bundlePath to item 1 of argv
  set expectedURL to item 2 of argv
  set appBundle to current application's NSBundle's bundleWithPath:bundlePath
  set appID to (appBundle's bundleIdentifier()) as text
  set screens to current application's NSScreen's screens()
  set {{fx, fy}, {fw, fh}} to ((screens's firstObject())'s frame()) as list
  repeat 40 times
    set targetPID to missing value
    repeat with proc in (current application's NSRunningApplication's runningApplicationsWithBundleIdentifier:appID)
      if ((proc's bundleURL()'s |path|()) as text) is bundlePath then
        set targetPID to (proc's processIdentifier()) as integer
      end if
    end repeat
    if targetPID is not missing value then
      tell application "System Events"
        set nativeProc to a reference to (first application process whose unix id is targetPID)
        if (get unix id of nativeProc) is not targetPID then error "Could not identify this review process."
        if (exists window 1 of nativeProc) then exit repeat
      end tell
    end if
    delay 0.25
  end repeat
  if targetPID is missing value then error "No window for this build."
  tell application "System Events"
    set webProc to first application process whose bundle identifier is "app.vezham.ark"
    set webWindow to front window of webProc
    if not my hasReviewAddress(webWindow, expectedURL, 5) then error "Ark has switched tabs or its address is hidden."
    set {ax, ay} to get position of webWindow
    set {aw, ah} to get size of webWindow
    set midX to ax + aw / 2
    set midY to fh - ay - ah / 2
    if value of attribute "AXFullScreen" of webWindow is true then
      set value of attribute "AXFullScreen" of webWindow to false
      delay 1.2
      if not my hasReviewAddress(webWindow, expectedURL, 5) then error "Ark has switched tabs."
    end if
  end tell
  set chosenDisplay to screens's firstObject()
  repeat with displayRef in (current application's NSScreen's screens())
    set {{dx, dy}, {dw, dh}} to (displayRef's frame()) as list
    if midX ≥ dx and midX < dx + dw and midY ≥ dy and midY < dy + dh then set chosenDisplay to contents of displayRef
  end repeat
  set {{sx, sy}, {sw, sh}} to (chosenDisplay's visibleFrame()) as list
  set leftWidth to sw div 2
  set topEdge to fh - sy - sh
  tell application "System Events"
    if (get unix id of nativeProc) is not targetPID then error "The review app has changed."
    set position of webWindow to {sx, topEdge}
    set position of window 1 of nativeProc to {sx + leftWidth, topEdge}
    -- vx-bot/NOTE: After a cross-display move, AppKit may briefly constrain the new size to the old screen.
    repeat 3 times
      delay 0.35
      set size of webWindow to {leftWidth, sh}
      set position of webWindow to {sx, topEdge}
      set size of window 1 of nativeProc to {sw - leftWidth, sh}
      set position of window 1 of nativeProc to {sx + leftWidth, topEdge}
      delay 0.25
      set {webX, webY} to get position of webWindow
      set {webWidth, webHeight} to get size of webWindow
      set {nativeX, nativeY} to get position of window 1 of nativeProc
      set {nativeWidth, nativeHeight} to get size of window 1 of nativeProc
      if webX ≥ sx - 2 and webX + webWidth ≤ nativeX + 2 and nativeX + nativeWidth ≤ sx + sw + 2 and webWidth ≥ leftWidth - 2 and nativeWidth ≥ sw - leftWidth - 2 then exit repeat
    end repeat
    if webX + webWidth > nativeX + 2 or nativeX + nativeWidth > sx + sw + 2 or webX < sx - 2 then error "The current screen cannot fit both windows."
    perform action "AXRaise" of webWindow
    perform action "AXRaise" of window 1 of nativeProc
    return {targetPID, webX, webWidth, nativeX, nativeWidth}
  end tell
end run

on hasReviewAddress(parentView, expectedURL, levelsLeft)
  tell application "System Events"
    if exists (first button of parentView whose value is expectedURL) then return true
    if levelsLeft is 0 then return false
    set groupsToCheck to (every UI element of parentView whose role is "AXGroup" or role is "AXSplitGroup" or role is "AXToolbar")
    repeat with childView in groupsToCheck
      if my hasReviewAddress(contents of childView, expectedURL, levelsLeft - 1) then return true
    end repeat
  end tell
  return false
end hasReviewAddress
