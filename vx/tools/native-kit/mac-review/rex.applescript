on run argv
  set wantedSession to item 1 of argv
  set wantedHost to item 2 of argv
  set bootFile to item 3 of argv
  set cmd to read POSIX file bootFile as «class utf8»
  tell application id "com.superlogical.rex"
    set matching to {}
    repeat with candidate in every session
      if (remote of candidate) and (name of candidate as text) is wantedSession and (host name of candidate as text) is wantedHost then
        set end of matching to contents of candidate
      end if
    end repeat
    if (count matching) is not 1 then error "Expected one matching remote Rex session. Check VX_REX_HOST and VX_REX_SESSION."
    set destination to item 1 of matching
    set ready to false
    repeat with labHost in every host
      if (name of labHost as text) is wantedHost and (connected of labHost) then set ready to true
    end repeat
    if not ready then error "The selected Rex host is disconnected."
    run command cmd in destination at "/private/tmp"
  end tell
end run
