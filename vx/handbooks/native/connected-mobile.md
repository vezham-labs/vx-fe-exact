# Connected simulator builds

**Exact 2 reference.** For Exact 3, use the [standalone lab](./exact/mobile-lab.md).

Use this lane when a change needs a real SQLite store, sync, permissions or a
restart. For fast Contract and TypeScript edits, keep using the [Native Go
preview](./live-simulators.md). A preview discards state on project switches.

The [Actions workflow](../../../.github/workflows/native-connected.yml) builds
two standalone development clients for arm64 iOS Simulator and two for the
arm64 Android emulator. The iPhone, iPad and Duo run the same Apple pair.
The simulator IDs are `app.vezham.todos.lab` and `app.vezham.reminders.lab`.
A lab install can replace the corresponding lab client. It leaves the ordinary
apps and Native Go in place. Keep production data out of these clients.

## Rehearse the Todos scenario on macOS

Before dispatch, set `TODO_API_BIN`, `TODO_RESTORE_MAC` and `TODO_MAC_BAKER`
as in the [workspace setup](./connected-todos.md#exercise-disposable-identities-on-web-and-macos).
Use a trusted signed development host with the existing loopback and SQLite
grants. Stop other previews on the same port, then run

```sh
pnpm nx run todos-native:exact2-test-rehearsal-mac --skipNxCache
```

On 23 December 2026 the same eight Todos scenario groups used by the
simulator runner passed across four launches on macOS. The rehearsal
also checked three SQLite snapshots for the expected scopes, empty queues
and absence of stored tickets. It used Go revision `436aef2` with local
test identities.

On 26 December 2026 revision `6d4b368` passed nine Todos scenario groups
across five launches on the Mac with the same Go revision. Alice deleted
a task offline while Bob renamed it. On reconnect Alice could review
both versions even though the task had disappeared from her list. The
review survived restart and stayed private when switching accounts and
workspaces. Discarding the deletion kept Bob's revision and sent no write.
A fresh simulator build and four lab runs are still required.

The runner advances Exact's test seed on each launch so new edits get
distinct IDs. A queued write keeps its stored operation ID across restarts.
One dropped reply should cause exactly one repeated ID. Reusing the
default seed across launches caused a new edit to collide with an existing
operation and Go to return HTTP 422.

## Dispatch from the developer Mac

Review and publish the frontend inputs on `timeline`. Use a clean checkout at
the published commit and an authenticated GitHub CLI. For a complete run use

```sh
node vx/tools/native/connected-mobile.mjs ci both
```

For a build of just one product, choose one of the following targets.

```sh
pnpm nx run todos-native:exact2-build-connected-ci
pnpm nx run reminders-native:exact2-build-connected-ci
```

Each job checks the pinned Exact revision and builds a standalone development
client with the shared product TypeScript. Apple jobs verify the simulator
platform and signature. Android jobs verify the APK signature, bundle ID and
arm64 ABI. Artifacts expire after three days. These builds need no device
registration, signing credentials, distribution account or backend checkout.

## Collect a complete matrix

Use Node 24 on an Apple silicon Mac. Set `EXACT` to the pinned Exact checkout
and `TODO_API_BIN` to the trusted Darwin arm64 Go test service from
[the workspace proof](./connected-todos.md#workspace-isolation-proof).
Set `RUN` and `COMMIT` to the successful run ID and the independently reviewed
40-character frontend SHA. Use the same connected sources as that revision.

```sh
umask 077
stage=$(mktemp -d)
export VX_CONNECTED_ARCHIVES="$stage/archives"
node vx/tools/native/connected-kit.mjs "$RUN" "$COMMIT" "$stage/kit" &&
(cd "$stage/kit" && zip -q -0 -r ../kit.zip .) &&
shasum -a 256 "$stage/kit.zip"
```

The [collector](../../../vx/tools/native/connected-kit.mjs) requires all four
artifacts from one successful attempt. It compares GitHub's archive digests,
the inner file hashes, the run and project identity, and the source hash for
each build. On a slow connection, keep the private archive cache and retry
with a new output path that does not exist yet. Every cache hit is checked against the GitHub
digest again. If a partial rerun leaves mismatched attempts, rerun all four.
The private kit adds the Go binary locally. Transfer it over an authenticated
private connection and compare the ZIP checksum on the mini before extracting.
Keep both the kit and reports out of public artifacts.

## Run from Rex on the mini

Use a fresh directory beneath `~/VezhamSim`. Verify the archive against the
developer Mac's digest, then set `VX_LAB_DUO_UDID` to the dedicated
`Vezham Native Go Duo` simulator on iOS 27.3. Use `xcrun simctl list devices
available` to confirm it. Leave every target shut down before the run.
Only set `VX_LAB_SHARED=1` when sharing with one unrelated Apple session is
approved. The lab checks available memory and refuses an occupied target.
Use the existing iOS runtimes, Android SDK tools, AVD and Node 24.

```sh
echo "$SHA256  kit.zip" | shasum -a 256 -c - &&
ditto -x -k kit.zip kit &&
for family in iphone ipad duo android; do
  node kit/vx/tools/native/connected-lab.mjs "$family" || break
done
```

Each run uses the Native Go lab lock, installs the two lab clients in order,
compares installed code against the kit and shuts down its own target. The
Android emulator starts in read-only mode. Only the pinned Duo test helper
is compiled on the mini. A successful run writes `kit/<family>-passed.json`
after shutdown. It records the run, artifact and installed hashes, OS, app
launches, scenario checks and any fold measurements. Reports are exclusive
to one run directory. Resume a failed family with its own command.

The runner starts a disposable Go service for each product. The apps
reach a loopback relay on port 48786. Android uses a scoped ADB reverse
mapping. The relay simulates network outages and drops acknowledgements
after a commit.

- Todos uses a temporary login for Alice in North or South and Bob in North.
  The generated client sends the in-memory ticket to the v1 workspace API
  through the relay. A separate Bob session checks the service directly.
- Reminders retains its existing scoped list routes and relay-supplied test
  identity. The signed-in Todos checks apply only to Todos.

The runner removes temporary service data on exit. Use the standalone
lab clients for these checks. Keep service grants and credentials out of
Native Go.

## What a pass covers

- **Todos** checks blank and oversized input, draft retention on rejection,
  offline add and restart, a write confirmed on retry, completion, reopening,
  another member's edit, conflict review after a rejected deletion, explicit
  discard and remaining counts. It also checks offline
  sign-out, refusal to reopen when offline, isolation of drafts and queues,
  membership loss, unauthorized requests and expiry on the Contract clock.
- **Reminders** checks owner sharing, role changes, navigation, offline notes,
  a stale update and explicit discard, one leap-day successor after retry,
  viewer controls and removal of revoked content across restart.
- **Duo** checks both drafts through closed, bent, expanded and closed states.
  The agent checks hinge readings, viewport segments, text and enabled actions.
  Review visual layout, assistive technology and touch targets separately.

This exercise uses test identities and manual sync. It does not establish real
sign-in, background delivery, platform link association, hardware performance
or release readiness.

## Check the four reports

Copy the four `<family>-passed.json` files from the mini into a fresh private
directory on the developer Mac. Compare their SHA-256 digests with the
values printed on the mini. Keep the original, locally collected plan as
the reference. Use the same checkout that generated it.

```sh
export VX_CONNECTED_RUN="$RUN" VX_CONNECTED_COMMIT="$COMMIT"
export VX_CONNECTED_PLAN="$stage/kit/plan.json"
export VX_CONNECTED_REPORTS="${reports:?Set an absolute path to the returned reports}"
pnpm nx run native-go:exact2-test-connected-reports --skipNxCache
```

The target compares each report with the run, attempt, commit, Go service
digest, local sources and artifact metadata. It checks the installed
Android APK hashes, matching Apple executable hashes across simulators,
launch counts, ordered scenarios, fold results and shutdown status.
A complete run requires 56 scenario groups and 40 launches across the four
targets. Only then does it write `verified.json` with the plan and report
hashes. It refuses to replace an earlier summary. The reports and plan must
come from the trusted transfer and collection steps above.

On 23 December the verifier passed local fixture tests and rejected a copy
of the 17 December reports. Those reports cover the older five-check Todos
client. A pass on the updated client still requires a new Actions build and
the four lab runs.

## Verification on 17 December 2026

[GitHub Actions run 49945673349](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49945673349)
built all four artifacts on attempt 1 at frontend commit `03869c3`. The lab
used the Go workspace service at `436aef2` and the local test tools at
`980ce9e`. GitHub built the apps. The mini ran each target separately via Rex.

| Target                | Runtime            | Todos checks | Reminders checks | Report SHA-256 prefix |
| --------------------- | ------------------ | ------------ | ---------------- | --------------------- |
| iPhone 17 Pro         | iOS 26.3           | 5/5          | 5/5              | `be2a455e7d98`        |
| iPad Pro 11-inch (M5) | iOS 26.3           | 5/5          | 5/5              | `898cc994da89`        |
| Dedicated iPhone Duo  | iOS 27.3           | 5/5          | 5/5              | `d40e1773e1a8`        |
| Medium Phone          | Android 16, API 36 | 5/5          | 5/5              | `d15e270d7a90`        |

All 40 scenario groups passed across 36 app launches. Each Apple client
had the same installed executable hash on all three simulators. Both
installed APKs matched their Actions payloads. The service used fresh test
workspaces per product and target. The second member accessed the service
directly. These checks did not connect a phone to a live browser session.

Both Duo drafts survived widths of 382, 867, 867 and 382 points. The hinge
reported 133.79° for the 130° request and two viewport segments. Add and
Save stayed enabled. All three Apple simulators shut down, the read-only
Android emulator disconnected and the lab released its lock.

On the verifying Mac, `test-output/native/connected-49945673349/` holds the
four reports, the checked build plan and `verified.json`. These are local,
ignored files. Keep the complete hashes with the run evidence.
