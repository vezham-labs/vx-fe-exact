use framework "AppKit"
use scripting additions

on run argv
  set bundlePath to item 1 of argv
  set expectedURL to item 2 of argv
  set appBundle to current application's NSBundle's bundleWithPath:bundlePath
  set appID to (appBundle's bundleIdentifier()) as text
  set screens to current application's NSScreen's screens()
  set {{sx, sy}, {sw, sh}} to ((screens's firstObject())'s visibleFrame()) as list
  set {{fx, fy}, {fw, fh}} to ((screens's firstObject())'s frame()) as list
  set leftWidth to sw div 2
  set topEdge to fh - sy - sh
  repeat 40 times
    set targetPID to missing value
    repeat with proc in (current application's NSRunningApplication's runningApplicationsWithBundleIdentifier:appID)
      if ((proc's bundleURL()'s |path|()) as text) is bundlePath then
        set targetPID to (proc's processIdentifier()) as integer
      end if
    end repeat
    if targetPID is not missing value then
      tell application "System Events"
        set nativeProc to first application process whose unix id is targetPID
        if (exists window 1 of nativeProc) then exit repeat
      end tell
    end if
    delay 0.25
  end repeat
  if targetPID is missing value then error "No window for this build."
  tell application id "app.vezham.ark"
    if (URL of current tab of window 1 as text) does not start with expectedURL then error "Ark has switched tabs."
  end tell
  tell application "System Events"
    set webProc to first application process whose bundle identifier is "app.vezham.ark"
    set size of window 1 of webProc to {leftWidth, sh}
    set position of window 1 of webProc to {sx, topEdge}
    set size of window 1 of nativeProc to {sw - leftWidth, sh}
    set position of window 1 of nativeProc to {sx + leftWidth, topEdge}
    if (item 1 of (position of window 1 of nativeProc)) < (sx + leftWidth - 12) then error "The current screen cannot fit both windows."
  end tell
end run
