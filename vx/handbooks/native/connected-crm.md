# Connected CRM · v0.9.9

[Native architecture](./README.md) · [Rollout](./rollout.md) · [Component pilot](./crm.md)

## What changed

The first connected workflow is a shared note on a contact. It exercises a common SaaS problem. Two people can work on the same record, lose connectivity and return with different permissions. All contacts and accounts in this exercise are synthetic. The directory, attachments and existing Native Go interactions remain local demonstrations.

On the web, select a contact and choose **Open shared note**. The application needs a same-origin service for `/auth/` and `/api/v1/`. The connected test starts its own local issuer, service and browser. The normal preview server alone cannot sign anyone in. Apple and Android use a separate [Exact 3 lab app](../../../apps/crm-native/exact3/connected/app.contract) with identifier `app.vezham.crm.exact3.lab`. Native Go keeps its existing restriction on networked previews.

| Responsibility      | Implementation                                                                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and access | The Go service in `27-vx-be/apps/todo-api` intersects workspace membership with an explicit `crm_workspaces` grant. Native bearer tokens also need `crm.read` and, for changes, `crm.write`.                   |
| Shared data         | One SQLite database per workspace. Each contact has a versioned note. Receipts bind an account and operation to the original request.                                                                          |
| Client behavior     | [`@vx/crm/connected`](../../../packages/vx/products/crm/src/connected.ts) validates the scope and the response, queues a single decision per contact and checks that a newer local edit cannot be overwritten. |
| Browser             | [React with local CSS](../../../apps/crm/src/pages/connected/index.tsx) and IndexedDB. The session uses a same-origin cookie. Recheck the current role on focus, reconnect and every 30 seconds.               |
| Apple and Android   | [Contract and shared TypeScript](../../../apps/crm-native/exact3/connected/app.ts) use `@vx/native` controls. The host retains the short-lived test grant, talks to loopback and writes the queue atomically.  |

### Save, review and retry

1. Open an authorized session before exposing a cached edit. An editor can save one change offline after the initial load. Cold start requires a fresh membership check.
2. **Save offline** persists the draft. **Sync** sends the reviewed version and an operation UUID. The server accepts trimmed notes of 1–240 UTF-16 units for fixture contacts 1–10,000.
3. On a lost response, retry the same operation. A repeated request returns the original receipt. Read the latest authorized version before clearing the pending edit. A colleague may have saved another version since the receipt was issued. A changed request under that ID is rejected. A stale version returns the shared revision for review.
4. **Keep mine** queues a new decision against that shared revision. **Use remote** discards the local version. Downgrading a user hides queued edits. Revoking membership blocks access. Restoring the same editor lets them recover their queue.

Use this pattern for the next product only after defining the record identity, access policy, conflict rules and retention requirements for that product.

## Shared CRM contract

The Go service owns `apps/todo-api/crm.openapi.v1.json` in `27-vx-be`. The web and Exact 3 clients share the [reviewed schema](../../../packages/vx/products/crm/src/generated/crm.openapi.v1.json) and [generated TypeScript](../../../packages/vx/products/crm/src/generated/contacts.generated.ts). The host still validates each response at runtime.

- Run `pnpm nx run @vx/crm:test-contract` for frontend QA. It checks the snapshot and generated types without a backend checkout. The [contract tests](../../../packages/vx/products/crm/tools/contract.test.mjs) reject changes to login and workspace requirements, receipts, conflicts and text limits.
- Run `pnpm nx run @vx/crm:check-contract` to compare both files with the sibling Go checkout. Set `CRM_OPENAPI` to a reviewed schema path for another checkout.
- After reviewing a service change, run `pnpm nx run @vx/crm:generate-contract`, inspect both files and rerun both checks. The generator uses `openapi-typescript@7.10.1`. For offline runs set `CRM_OPENAPI_BIN` to a local copy of that version.

New saves trim U+0085 at the boundaries of pasted text. An existing queue keeps its original operation ID and request body. The client compares the receipt with the text Go stores. Editing the queued request during a retry would break its link to the original receipt.

## Local checks

Use the workspace's pinned Node, pnpm and [Exact 3 checkout](./exact/migration.md), plus Go 1.25 with CGO. Run from the frontend root with the two repositories next to each other. All accounts, databases and test grants are disposable.

```sh
export VX_CRM_OUTPUT="$(mktemp -d)"
export TODO_API_BIN="$VX_CRM_OUTPUT/todo-api"
(
  cd ../27-vx-be/apps/todo-api &&
  go test -race -count=1 ./... &&
  go vet ./... &&
  go build -o "$TODO_API_BIN" .
)
pnpm nx run-many -p @vx/crm crm -t test typecheck --parallel=1
NODE_ENV=production V_IS_DEBUG=false pnpm nx run crm-e2e:test-connected
NODE_ENV=production V_IS_DEBUG=false pnpm nx run crm-e2e:e2e --retries=0 --workers=2
pnpm nx run crm-native:test-connected-mac
pnpm nx run @vx:test:release --skipNxCache
pnpm nx run @vx:@vx-ws/audit --skipNxCache
pnpm nx run-many -p crm-native -t test-web test-mac test-ios test-android --parallel=1
```

The [browser test](../../../apps/crm-e2e/connected.mjs) exercises the actual authorization redirect, server session, offline save, restart, competing write, lost reply, both review choices, reader downgrade and sign-out in another tab. A [public-client protocol test](../../../apps/crm-e2e/native-session.mjs) obtains a token from the same local issuer using PKCE, reads revision 2, writes revision 3 and revokes its token. The second browser account still reads revision 3. The standard native UI tests use short-lived loopback grants supplied by the [lab harness](../../../apps/crm-native/lab/go.mjs). The [Mac recovery test](./service-recovery.md#recover-a-draft-in-the-mac-app) also exercises the Swift host with a local issuer token. The launcher handles the exchange. A system browser and a platform credential store remain untested.

## Replay on the lab mini

### Prepare on the developer Mac

Build the Go binary on Apple silicon. The kit includes the [Duo helper](./exact/native-go-ios.md#optional-duo-fold-check). With the variables above, run the following commands.

```sh
pnpm nx run crm-native:build-connected-ios
pnpm nx run crm-native:stage-connected-android
```

Set `VX_CRM_IOS_APP` to the path printed after `PASS ios app` and `VX_CRM_ANDROID_STAGE` to the directory printed after `Stage` by the Android command. Either platform can be omitted. Keep `crm-ios-inputs.json` next to the built simulator app until packaging finishes. Run `pnpm nx run crm-native:prepare-connected-lab`. It checks the iOS input hashes, bundle contents, signature and simulator architecture. It also checks the strict Android result and compares the staged files with current sources before and after copying. The command prints the archive path and SHA-256.

Rebuild a stale app or stage. The [input checks](../../../apps/crm-native/exact3/connected/inputs.mjs) catch accidental changes on the developer Mac. The local receipt provides no independent proof of who built the app.

Transfer the archive privately through the lab connection. Compare its digest with the one from the developer Mac before extraction. On the mini, use a new owner-only folder, extract the archive and work from that folder. Use the same arm64 Go binary on every target. No Apple team credentials are required.

### Apple simulators

```sh
umask 077
export TODO_API_BIN="$PWD/todo-api"
ditto -x -k ios.zip .
xcodebuild build-for-testing -scheme Observe -project Observe.xcodeproj \
  -destination 'generic/platform=iOS Simulator' -configuration Release \
  -derivedDataPath "$PWD/crm-derived" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES
node apps/crm-native/lab/connected-ios.mjs iphone &&
node apps/crm-native/lab/connected-ios.mjs ipad &&
node apps/crm-native/lab/connected-ios.mjs duo &&
node verify-connected.mjs iphone ipad duo
```

The [Apple runner](../../../apps/crm-native/lab/connected-ios.mjs) creates and removes its own simulator per run. It checks each XCTest result, the window width, the Duo angle when applicable and a separate Go read by a second user. Inspect the per-device folder for the test logs, XCTest bundles and `passed.json`. A failure stops the sequence.

### Android emulator

The mini keeps a private tool directory under `~/.local/share/vezham/toolchains/exact3-c4ad19469dad`. The activation script selects Rust and Cargo 1.100.1, the arm64 Android target, the Exact checkout at `c4ad19469dad4a860ec2389223e894a86c683187` and its TypeScript tools for the current shell. The CLI reports its own version, `0.1.0`. Use the checkout revision to identify the Exact 3 implementation. Preserve the versioned tool directory when clearing a run. A fresh shell passed `exact check android --strict --json` with zero errors and findings. The mini uses a source snapshot and a prebuilt compiler. Run Nx commands that require Git metadata in the full developer checkout. Sourcing the script leaves the login profile unchanged.

The versioned installation used about 3.8 GiB with the warm build cache. Exact requires Android Build Tools 37.0.0 for final APK verification. The private SDK includes that version and links to the mini’s existing SDK for the emulator, system images, platform tools, platforms, NDK and Build Tools 36.1.0 used by the lab runner. If Android Studio moves its SDK, check these links before downloading another image. Use a separate versioned directory when changing the Exact pin.

To reuse the installation, start in the newly extracted kit on
`vezham-lab-mini`. Check the [Exact revision](../../tools/native-kit/exact3-runtime.mjs)
before selecting the tool directory. Run this check in each new shell.
Expect Rust and Cargo 1.100.1 and a passing Android report. If anything
fails, stop before building and check the activated paths.

```sh
source "$HOME/.local/share/vezham/toolchains/exact3-c4ad19469dad/activate.sh" &&
rustc --version &&
cargo --version &&
test -d "$(rustc --print target-libdir --target aarch64-linux-android)" &&
test -x "$ANDROID_HOME/build-tools/37.0.0/apksigner" &&
test -x "$ANDROID_HOME/build-tools/36.1.0/aapt2" &&
(cd project && exact check android --strict --json)
```

Build and run from the same kit folder. The subshell keeps build commands
in the Exact checkout and test output in the kit folder.

```sh
export TODO_API_BIN="$PWD/todo-api"
export LAB="$PWD"
(
  cd "$EXACT3" &&
  sh android/hybrid/build.sh "$LAB/project" --out "$LAB/crm.apk" \
    --profile host-dev --core --allow-cleartext --steps
) &&
node apps/crm-native/lab/connected-android.mjs &&
node verify-connected.mjs android
```

Use this build only with the lab loopback service. The [Android runner](../../../apps/crm-native/lab/connected-android.mjs) checks the APK, starts a read-only instance of `Medium_Phone_API_36.1` on port 5584 and verifies the installed artifact. Its two ADB reverse mappings connect the emulator to a temporary grant service and the Go process on the mini. Wait for the Apple simulators to stop before starting Android.

### Verify all four reports

Run `node verify-connected.mjs` in the extracted folder once all four targets pass. The [verifier](../../../apps/crm-native/lab/verify-connected.mjs) compares every report with the Go binary, checks the app or APK digest and requires revision 2. It also reopens the twelve XCTest bundles, confirms the relaunch and conflict process IDs and checks Duo fold measurements. Use a fresh extraction for another complete run so the verifier can distinguish the successful reports.

## Evidence from 31 December 2026

These results used a local Go build made while the CRM changes later committed in `bfcccf6` were pending. Its embedded revision is `1e56b85` with `vcs.modified=true`. Use the binary digest below to identify the four mobile runs. The [clean service comparison](./service-recovery.md) used a different binary. The directory regression suite and the connected note test are separate.

| Check                          | Result                                                                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Go                             | Race-enabled service tests and vet passed. Coverage includes concurrent edits, idempotency, restart, scope checks and isolation.                                       |
| Shared TypeScript and web      | 12 product tests, 3 React tests, type checks and 28 browser regression cases passed. The additional connected Chromium and native protocol checks passed against Go.   |
| macOS                          | 11 AppKit launches passed, including restart, both conflict decisions, workspace switch, downgrade, revoke, restore and revision 3 readback.                           |
| CRM Contract regressions       | All four Nx targets passed. They cover directory search, offline conflict handling and workspace changes. The web browser cases and the 12-step AppKit run passed too. |
| iPhone 17 Pro · iOS 26.3       | 4/4 XCTest phases passed at 402 pt.                                                                                                                                    |
| iPad Pro 11-inch M5 · iOS 26.3 | 4/4 passed at 834 pt.                                                                                                                                                  |
| iPhone Duo · iOS 27.3          | 4/4 passed at 0°, 130°, 180° and 0°. Window widths were 466, 951, 951 and 466 pt.                                                                                      |
| Android                        | 4/4 standalone APK checks passed on Medium Phone API 36.1 arm64. The runner verified the installed APK, revision 2, reader access and emulator shutdown.               |

On each Apple simulator the editor saved a draft, relaunched after another user changed the record, reviewed the conflict, chose **Keep mine** and synced revision 2. The other account confirmed the saved value through Go. Relaunching with reader access removed editing controls. The first iPhone attempt encountered a reset on an idle test connection after the draft step. The harness now opens a fresh connection for the next API call. The complete rerun passed.

The Android run used the same Go binary and the same four phases. Earlier attempts exposed a missing build tool, an unresolved system image path, an Android system window that hid the controls and a delay between emulator exit and ADB disconnect. The SDK links and Build Tools version above resolve the setup issues. The read-only emulator uses two virtual CPUs for the run. The saved AVD retains its one-core setting. The runner checks the button and its context in one accessibility tree, requires the CRM window to have focus before typing or tapping and waits up to 40 seconds for both shutdown signals. It never retries a tap.

The combined verifier matched four reports to the same Go binary and reopened all twelve XCTest bundles. The installed APK matched the output of the Exact 3 build. These SHA-256 values identify this lab run only.

| Artifact             | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| Go API               | `6ab5bea76f809fec6a5abc3e5865a29bef4a68c39612e11f66d81a87efa3bf09` |
| Simulator executable | `f7809770a6936808fff27576f44adb828b40aa7f4ca3fd7ffe3530a08d5c089e` |
| Android APK          | `8ee1687c0eddbdb53d230207aff19cf6734753d839d1d14fae361eb7ab8b3d80` |

To recheck the retained evidence on the mini, use a subshell. The private copy includes the four successful reports, test bundles, executables and verifier. It excludes databases and access grants.

```sh
(
  cd "$HOME/.local/share/vezham/reports/crm-v099-1Gn8AJnF" &&
  node verify-connected.mjs
)
```

## Lost acknowledgement with another editor

At frontend `fbbe3428`, a second editor could change the note after the first write succeeded but before the first editor received a reply. The earlier client showed the original receipt at revision 4 as current even though revision 5 had already been saved. After accepting a receipt, the shared client now reads the latest authorized revision before clearing the queue. If the read fails it keeps the original operation for another retry.

With the [clean Go build](./service-recovery.md) at `bfcccf6`, the browser restored the pending edit after restart, retried the original operation and displayed revision 5. The macOS test passed 14 launches, including delayed acknowledgement and reopening the current note. The 14 shared tests, three React tests and both type checks passed. The mobile results above predate this fix.

## Contract and retry verification

The frontend changes through `222bf8e9` were checked locally with Go `04cbfb0`. All 16 shared product tests, three contract test groups and both schema comparisons passed. Chromium passed five connected scenarios with a local issuer, including a retry that sent the same normalized text. AppKit passed 14 launches through revision 5. A separate client check replayed an older queued operation containing U+0085 after the service had already accepted it. The queue cleared and Go retained a single revision.

The directory suite passed all 28 browser cases with retries disabled. Workspace checks passed across 12 projects for types, 19 for lint and eight for unit tests (93 tests). The 202 release tests and 98 Native Go host tests passed locally.

The [recovery rehearsal](./service-recovery.md) passed both schema checks. A previous simulator build without an input receipt was rejected before packaging. The four mobile results above predate the retry and schema changes.

## Browser session isolation

At `a8aa27fc` the [connected Chromium suite](../../../apps/crm-e2e/connected.mjs) passed eight scenarios against Go `04cbfb0` and a local OpenID Connect issuer. Run `NODE_ENV=production V_IS_DEBUG=false pnpm nx run crm-e2e:test-connected --skipNxCache` after setting `TODO_API_BIN` as described in [local checks](#local-checks).

- Signing out clears the other tab's note, pending text, account and Sync control even when that tab cannot reach Go. The same-origin channel sends only a change notification. A new login must verify access before restoring a queue from IndexedDB.
- Signing in as another editor in the same browser or switching to South hid the North draft. Returning as its owner restored it. Removing the session cookie blocked a stale Sync.
- A browser reporting offline still reached Go on focus and received HTTP 403 after membership revocation. A genuine connection failure allowed an offline save without extending the existing expiry time. The short-lived session closed while offline.
- A provider logout closed the matching session on the next check. The second account stayed usable and redelivering the notification left the replacement session intact.

These checks cover the web client. They use disposable identities. A deployed tenant and signed platform sign-in remain separate release checks.

### Contact changes during sign-in

The [session listener](../../../apps/crm/src/pages/connected/watch.ts) belongs to one contact and one login. When the contact changes, it cancels outstanding requests and removes the expiry timer, polling and browser listeners. The page hides contact details while checking access. A late save or sync response cannot enable the next editor.

The [browser test](../../../apps/crm-e2e/connected.mjs) holds a successful Go session reply for the north workspace. While that reply is pending, the user opens the south workspace. Chromium must cancel the north request. After the proxy releases the old reply, the south workspace must still be read-only with no private draft, editor or sync button. Returning to north must recover the draft.

The [directory](../../../apps/crm/src/pages/home/index.tsx) restores saved changes after React mounts and before enabling edits. If session storage is unavailable, it warns that changes last until reload. An unsaved draft survives resizing or changing the language. Opening a different contact clears the editor. The [storage tests](../../../apps/crm/__tests__/storage.test.tsx) cover server rendering, recovery and unavailable storage.

## Browser accessibility

The [connected test](../../../apps/crm-e2e/connected.mjs) scans eight browser states with axe-core while the local issuer and Go service are running. The compact light layout uses 390 CSS pixels. The wide dark layout uses 1160. Each covers the editor and a conflicting note. The compact layout also covers a recovered draft, read-only access, revoked access and sign-out. The scan requires a single main landmark, one visible top-level heading and no page-level horizontal overflow.

The [directory test](../../../apps/crm-e2e/src/directory.test.ts) opens a contact on a narrow screen, widens the view and returns to the compact layout. The contact is the page heading when the directory is hidden and a second-level heading beside the directory. The same React update changes both elements. The separate [web accessibility suite](./web-release.md#check-the-production-pages-for-accessibility) checks light and dark directory layouts, English and Spanish conflicts and the offline page.

With Go `04cbfb0` and the local issuer, all eight connected scans passed on 31 December 2026. There were no automated violations, incomplete rules or horizontal page overflow. All nine account and sync scenarios passed, including the delayed reply. All 28 directory cases passed with retries disabled.

## Local verification on 31 December 2026

With frontend `ea51f1f9` and Go `04cbfb0`, the production web checks passed 56 scans across CRM, Todos and Notes. The eight connected CRM scans above use a separate session with the local issuer. AppKit passed 14 CRM launches and the component catalog checks. The Todos sign-in and logout suites also passed. Go rejected both a replay and a new write submitted together after the editor lost write access.

The uncached [repository audit](../audits.md) reported Fallow average maintainability of 90.4 and React Doctor 91. Both met the required 90. React Doctor flagged the complexity of the connected page and the sequential fold checks. Run the folds in order because they share one simulator. All 204 release tests passed, including the [lab input checks](../../../apps/crm-native/lab/inputs.test.mjs). The Android runner matches the entire ADB serial. An offline entry still reserves the emulator until it disappears.

The private lab archive passed local validation. The developer Mac retains the check summary in `dist/release/ea51f1f951194351627d602fa93e53e83d6e7855/crm-review/summary.json`. The [mobile rerun](#connected-mobile-rerun) used the replacement kit below and the [installed toolchain](#android-emulator).

### Browser rollback against two Go versions

The [signed-in rollback rehearsal](./service-recovery.md#recover-a-signed-in-crm-draft)
uses the current React client across two service downgrades. At `f16bdd70`
the three rollback checks passed alongside all nine connected scenarios
and eight accessibility scans. The original offline edit stayed private
until its owner signed back in. After a lost response the client retried
the same operation and Go kept one receipt. This check uses a local issuer.

At `deb22436` the same checks passed after the test began validating each
issuer exchange and the complete retry body. Fallow scored 90.3 for
average maintainability and React Doctor scored 91. Both gates remain
at 90. The private evidence on the developer Mac is in
`dist/release/deb224366aa24eb2eca31ac3efc752a6d4e303b7/web-crm-recovery/summary.json`.
The report identifies each tested revision and includes hashes of the
two web reports, both browser scans and the Go recovery report.

### Mac recovery against two Go versions

At `1c38b305`, the [Mac recovery test](./service-recovery.md#recover-a-draft-in-the-mac-app)
passed 11 launches with three PKCE exchanges and one token revocation.
The older service denied access both before and after a lost reply.
When the candidate returned, retrying the pending edit produced one
revision and one SQLite receipt. The standard Mac suite passed its
14 launches through revision 5.

The browser passed nine connected scenarios, three recovery checks and
eight accessibility scans. All 208 release tests passed. Fallow scored
90.3 for average maintainability and React Doctor scored 91. The lab
packager rejected the previous iOS build after the Swift changes.
The replacement kit passed local verification. Only `ios.zip` changed
across the 23 files. The six files in the iOS app matched the build
receipt. The Android sources passed the strict check. The mini builds
the APK from those sources using the [retained tools](#android-emulator).

The developer Mac keeps `summary.json` and `crm-lab.tgz` in
`dist/release/1c38b30588ae98d010534f64a31f20b118b29af4/crm-apple-review/`.
Compare the archive against SHA-256
`6f1bf80da54b91b6f74b6c0ebb2eb2ed90038b0a2d4ca5eb0c0348965dceae6a`
if transferring this copy. Follow the [lab procedure](#replay-on-the-lab-mini)
to repeat the run.

## Connected mobile rerun

On 31 December 2026 the standalone CRM app passed 16 checks on
`vezham-lab-mini` with Go `04cbfb0`. The kit came from frontend
`1c38b305`. All nine iOS inputs, all nine Android inputs and the lab
scripts matched the checkout at `2611bc82`. The mini reused its pinned
Exact 3 and Rust tools. The Android strict check passed before the build.
The cached Android build took about 17 seconds on this run. Cargo reported
unused imports and variables. APK verification passed. All 209 release
tests passed on the developer Mac.

| Target                           | Checks | Window width                                      |
| -------------------------------- | -----: | ------------------------------------------------- |
| iPhone 17 Pro, iOS 26.3          |    4/4 | 402 pt                                            |
| iPad Pro 11-inch M5, iPadOS 26.3 |    4/4 | 834 pt                                            |
| iPhone Duo, iOS 27.3             |    4/4 | 466 → 951 → 951 → 466 pt at 0°, 130°, 180° and 0° |
| Android, Medium Phone API 36.1   |    4/4 | Width unmeasured                                  |

Each run saved a draft offline and reopened it after a second editor
changed the contact. The first editor chose **Keep mine** and synced.
The second account read the saved note at revision 2. Relaunching with
reader access removed editing controls.

The combined verifier reopened all 12 XCTest bundles, checked relaunch
process IDs and matched the reports to the Go and client binaries.
The Android runner also compared the installed APK with the build and
waited for the emulator and ADB connection to close.

The mobile tests used short-lived local grants. The [lost reply test](#lost-acknowledgement-with-another-editor)
ran separately on web and macOS. Platform sign-in, hardware tests and distribution remain open.

The developer Mac keeps the four reports and the combined verification
log beside `dist/release/1c38b30588ae98d010534f64a31f20b118b29af4/crm-mobile-replay/summary.json`.
To verify the retained test bundles on the mini, run the following.

```sh
(
  cd "$HOME/.local/share/vezham/reports/crm-v099-zt8QOelj" &&
  node verify-connected.mjs
)
```

| Artifact                  | SHA-256                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| Go API                    | `6605f23a4d2cfcd266b155d629db091c3e7b66dff52f6486d4cb4fa7c8b9f28a` |
| Simulator executable      | `f0fb9057545bea7f2b82b680b1e5ae942393e1ee2be1cf92ed3b27d431586c8c` |
| Android APK               | `567168b93d0058d08d4eb723690f49de0d66718e1ec5180f479ac64a617fc5fe` |
| Combined verification log | `a90b4f53964013b509ee34c8ccdb944b4151fde2be7a54c1c95c261ed0bf37d5` |

## Before a production release

- Use an approved tenant, HTTPS service and platform sign-in callbacks. Exercise renewal, expiry and revocation from the installed clients with secure credential storage.
- Replace the synthetic contact directory and attachment simulation with product-owned data and authorization. Decide draft retention, deletion and recovery on shared devices.
- Validate schema upgrades and rollback against representative copies. Review accessibility, localization, observability and load with the product owner.
- Build release artifacts through the reviewed provider workflows. Keep test grants, the Android cleartext exception, lab binaries and database files out of release bundles. Hardware validation and distribution remain separate decisions.
