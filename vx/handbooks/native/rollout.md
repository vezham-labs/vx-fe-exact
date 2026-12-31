# Vezham Native rollout

**[v1.0 build review](./v1-builds.md)** · [v0.9.9 connected CRM](./connected-crm.md) · [v0.9.8 CRM pilot](./crm.md) · [v0.9.5 functional review](./stabilization.md) · [Shared controls and checks](./controls.md)

[Architecture](./README.md) · [Exact integration](./exact/README.md) ·
[Native Go](./native-go.md) · [Central builds](./exact/defaults.md#mobile-builds) ·
[Release checks](#release-checks)

## Exact 3 migration

Exact 3 now drives the [workspace commands, CLI and launchers](./exact/defaults.md).
Use the [new product guide](./exact/generator.md) without a version flag.
Only explicit rollback targets use the frozen SDK. The default change leaves
production credentials, signing and release approval separate.

Track the [Todos port](./exact/migration.md) and the
[connected recovery rehearsal](./exact/connected-todos.md) separately
from the release checks below. Keep the original Exact 2 revision and
mobile kits available for rollback. Requalify storage,
identity, live previews and independent builds before switching the
release baseline.

Both pilots passed strict checks and Contract cases for iOS and Android.
The [installed app results](./exact/mobile-lab.md#standalone-app-results-on-28-december-2026)
cover the standalone Exact 3 targets. GitHub Actions built the two apps
for Apple and Android. On the mini, all [44 recovery launches](./exact/mobile-lab.md#hosted-recovery-totals)
passed across iPhone, iPad, Duo and Android. Two additional Duo runs
retained drafts through four positions. The Android results use the
[corrected builds](./exact/mobile-lab.md#android-emulator-recovery-after-both-fixes).
Keep the earlier private preflight separate.

Keep Exact 2 on hold. Track the standalone apps, Native Go live previews
and release approval separately. The local test identities exercise
workspace behavior. Real sign-in, secure session storage and an authorized
tenant are still required.

Use the isolated [Native Go Mac workflow](./exact/native-go.md) to review
the Exact 3 renderer and preview payloads. The [Android emulator workflow](./exact/native-go-android.md)
verified six updates from the developer Mac in one process on 29 December 2026.
The [results](./exact/native-go-android.md#lab-observations-on-29-december-2026)
cover the two in-memory pilots. The
[iPhone, iPad and Duo checks](./exact/native-go-ios.md#live-preview-results-on-29-december-2026)
passed on `3cb34ce2` using one GitHub-built arm64 simulator kit.
Two iPad reruns passed after an initial XCTest timeout. All three targets
switched previews in one process per simulator. These results cover the
fixed Todos and Notes session. Keep the installed protocol 2 kits separate.
General project pairing and release approval remain open.

The [paired generator](./exact/generator.md) defaults to Exact 3.
See the [verified cutover](./exact/migration.md#verified-migration-on-30-december-2026)
for the CLI, cloud builds and local checks.
The disposable Check Ins pair passed React, Playwright, Contract and
AppKit checks with the local Vx Native CLI. Both mobile targets passed
strict checks and engine tests. The sample has no installed mobile result.
[Opt-in Mac registration](./exact/generator.md#preview-a-generated-product-on-the-mac)
also passed with Check Ins and a grouped Calendar app. One AppKit process
handled six updates across those two apps, Todos and Notes. The mobile
preview hosts still accept only Todos and Notes.

At `cdaa956d`, [both optimized Mac apps](./exact/mac-release.md#fresh-builds-and-archive-replays-on-29-december-2026)
passed local recovery and a second run from the saved archives.
The [hosted web and Android comparisons](./hosted-builds.md#workspace-access-revision)
passed at `918fe437`. All three GitHub Mac pools ended without assigning
a worker. [Xcode Cloud build 3](./exact/mac-release.md#apple-silicon-trial-on-30-december-2026)
passed the unsigned Todos and Notes comparison on two independent actions
at `b34da749` on the isolated trial branch. The lab mini also reproduced both
apps on one host at `b51b7f5c`. Executable digests differed between the
two environments. Keep the paired evidence specific to each revision
and host configuration. The trial does not approve a release on `timeline`.

## Native Go launch checks

Use the [current simulator guides](./exact/defaults.md#mobile-builds) for mobile acceptance. Run the
iPhone 17 Pro simulator, iPad Pro simulator and stock Android emulator in order.
Keep web and macOS available locally. GitHub Actions builds the mobile binaries.
Collect physical device feedback from beta or public users after launch.
Hardware testing and TestFlight are outside the launch checks.

## Verification evidence

| Check                                                                                                | Confirmed result                                                                                                                                                     | Follow-up                                                                  |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| macOS client at `ca6da79`                                                                            | Todos → Inventory → Todos passed 96 steps and 44 assertions in one process.                                                                                          | Repeat after changes to the client.                                        |
| [iPhone Simulator](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49246309511) at `f00c927` | The same 96 steps and 44 assertions passed on iPhone 18 Pro, iOS 27.2.                                                                                               | Keep this earlier artifact separate from device builds.                    |
| [Local preview](./native-go.md#private-preview-proof)                                                | Two Nx workers paired independently. Contract and shared TypeScript changes, error recovery, worker replacement and switching with a poll in flight passed on macOS. | The two-Mac lab passed. Provision a shared worker before expanding access. |
| [Ad Hoc delivery](./adhoc.md)                                                                        | The release store passed a read-only check. Host tests used fixtures for package transfer, HTTPS installation and report validation.                                 | Optional after launch for hardware investigations.                         |
| [Stock Android fixture](./android.md#trusted-switching-fixture)                                      | The Mac adapter and the [v0.1 Android 16 emulator build](./live-simulators.md#native-go-v01-verification) each passed 47 steps and 19 assertions.                    | Repeat all four live Todos revisions after client changes.                 |

## Delivery order after v0.1

The table tracks local pilot evidence and remaining rollout checks. The numbered phases group work
by owner and dependency. The [connected Todos reference](./connected-todos.md)
maps the web, Go and Swift implementations to this workspace.

| Milestone | Deliverable                                     | Evidence needed to advance                                                                                                                                                                                                                                                                               |
| --------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v0.2      | Align the generators and verify a fresh product | [Passed on Mac, iPhone, iPad and Android](./live-simulators.md#generated-product-verification-for-v02) with a nested CLI project.                                                                                                                                                                        |
| v0.3      | Match the SwiftUI editor in Contract            | [Draft, resizing, large text and keyboard checks passed](./live-simulators.md#adaptive-todos-editor-for-v03). Review assistive technology separately.                                                                                                                                                    |
| v0.4      | Extend the simulator lab to Duo                 | [Duo preserved the draft and Save action across four poses](./live-simulators.md#duo-continuity-for-v04). [Both connected drafts survived the fold sequence](./connected-mobile.md#verification-on-17-december-2026).                                                                                    |
| v0.5      | Deliver connected Todos                         | [Web and standalone Mac passed against Go](./connected-todos.md#cross-client-mac-check). [Workspace checks passed separately](./connected-todos.md#workspace-isolation-proof). [Connected mobile checks passed](./connected-mobile.md#verification-on-17-december-2026).                                 |
| v0.6      | Extract reusable controls and tokens            | [Private catalog passed on Mac](#shared-components-after-connected-todos). Reminders uses all four controls on Mac, iPhone, iPad, Duo and Android. Visual and assistive technology reviews remain.                                                                                                       |
| v0.7      | Pilot a second SaaS workflow                    | [Generated Reminders pilot](./reminders.md) passed live edits on Mac, iPhone, iPad, Duo and Android. [Mac sharing and offline recovery passed](./reminders.md#connected-mac-pilot). [Connected mobile checks passed](./connected-mobile.md#verification-on-17-december-2026). Release checks remain.     |
| v0.8      | Generate paired products and close QA gaps      | [Vezham Notes](./notes.md) shares product rules across React and Contract. Both audit scores must stay at or above 90. [Live Notes](./notes.md#live-notes-on-26-december-2026) passed on all four targets. [Standalone Notes recovery](./exact/mobile-lab.md#hosted-recovery-totals) passed on all four. |
| v0.9      | Prove identity and workspace isolation          | [Local identities](#9-verify-signed-in-workspaces) passed on web, macOS and four mobile targets. Test the real sign-in flow and typed API with an authorized test tenant.                                                                                                                                |
| v0.9.9    | Integrate shared CRM notes and harden sync      | [Local issuer, Go API and standalone client evidence](./connected-crm.md). Production identity, signed releases and rollout approval stay separate.                                                                                                                                                      |
| v1.0      | Start cohort rollout                            | [Local measurements and rollbacks](#10-release-and-roll-back-the-first-cohort) cover Todos and Notes on web and macOS. Compare clean builds and obtain approval before expanding.                                                                                                                        |

Run the Compose comparison when the Android baseline and representative
screens are available. Keep stock Exact available throughout the pilot.

## Implementation phases

The platform team owns the client, CLI and workers. Product teams own
their tests and release decisions. The [lab results](./live-simulators.md)
cover the reference projects. Shared hosting, product integration and
rollout to additional teams are separate milestones.

### 0. Preserve the Todo reference — verified on web and Apple

Keep [the current example](./exact/README.md#how-todos-works-today) runnable without a backend.
Save the Exact commit, toolchain versions, device list and test results with each
reference build. Reuse the same add, trim, reject blank, complete, reopen, delete
and remaining-count scenarios across implementations. Recheck the baseline after
changes to the [native project configuration](./exact/README.md#native-project-configuration).

### 1. Centralize builds and verify the simulator matrix

The [centralized Todos build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49179660815)
passed on the second Mac with `app.vezham.todos`. For Native Go, request the
[Apple simulator kit](./native-go.md#test-an-iphone-simulator-on-mac-2) and
[stock Android APK](./android.md#trusted-switching-fixture) from the same
revision. Verify each artifact digest before running the offline switch
suite. Reuse that binary for the live Contract and TypeScript checks.

Check the actual Exact revision resolved by the
[launcher](../../../apps/todos-native/exact.mjs) against the approved commit.
Fail CI on a mismatch. Track patches separately and upstream generic fixes.

**Exit when** each simulator or emulator has a switching report and a
matching live report with four confirmed revisions, retained task state
and restored source hashes. Retain the build IDs and verified binary digests.
Record startup, frame times, memory, artifact size and build times before
evaluating Compose.

### 2. Prove that one Native Go installation can switch projects

Start with the [bundled Todos and Inventory previews](./native-go.md#one-host-two-previews).
Verify a fresh session in the same process on macOS and both Apple simulators.
On Android, use the trusted switching fixture and check that tasks and drafts
are cleared. It shares a runtime. Use dedicated builds for products that
require account or storage isolation.

**Exit when** Todos → Inventory → Todos reuses the installed binary with
no native rebuild or leaked task state. Verify credential separation,
rejected invitations and pending work on the authenticated worker and macOS
client. Track Android account isolation separately.

### 3. Connect Vx Native CLI to remote previews

The [local proof](./native-go.md#private-preview-proof) covers two independent Nx
workers, incremental source sync, single-use pairing, live edits, failure
recovery, worker replacement and a project switch during an active request.
The [v0.1 lab run](./live-simulators.md#native-go-v01-verification) verified
automatic pairing and live edits on all three mobile targets. Teams can
[register compatible apps and launch them through Nx](./internal-preview.md#daily-previews-on-vezham-lab-mini)
with a worker on the developer Mac. Apple clients include recent projects
and session logs. The SSH worker and shared service remain planned.

The [native generators](./internal-preview.md#create-a-native-product) now
register the local and lab targets. For wider rollout, extend the
[remote workflow](./native-go.md#remote-nx-preview-target) with capability
checks, remote build requests and status reporting. Share session code with `@vx-cli/dev`.
Verify sync, reconnection and QR pairing on the private worker.
Keep React and macOS commands usable independently of the preview service.

**Exit when** `pnpm nx run todos-native:dev` and the second project's `dev`
target launch independent previews without a local mobile build. Edit a Contract
screen and shared TypeScript, then recover from network loss and a compile error.
Confirm expired and reused codes fail, revoked access closes a session and
simultaneous developers receive only their own edits.
Verify a required native rebuild runs centrally and leaves web and Mac work usable.

#### First checkpoint for generated apps

Keep `@vx-cli/apple:app` for standalone SwiftUI apps and `@vx-cli/native:app`
for Exact. Compare their category and directory handling, app identity,
deployment settings and generated Nx targets. Keep product data and test
endpoints out of both generators. Review which SwiftUI adaptations belong
in the Apple template and test the corresponding behavior in Contract.

Follow the [generator guide](./internal-preview.md#create-a-native-product).
Use a disposable workspace and run `pnpm nx run native-go:test-generator`.
Field Notes, Orders and Customers each passed seven steps and three
assertions on macOS. On 16 December the generated Field Notes target
also [passed on the mini](./live-simulators.md#generated-product-verification-for-v02).
All three mobile targets confirmed two increments, a Contract change,
a shared TypeScript change and a reset using the central clients.

### 4. Match Apple behavior and extract shared UI

#### Adaptive editor and Duo

The [adaptive Todos editor](./exact/README.md#editing-and-live-state)
follows the [Swift reference](./connected-todos.md#what-to-reuse). Review
the [v0.3 checks](./live-simulators.md#adaptive-todos-editor-for-v03)
before changing the 620-point threshold. Keep the draft outside the
changing list layout. Check platform toolbar placement, focus, keyboard
shortcuts, scrolling and reachable actions.

Run the [Duo checks](./internal-preview.md#optional-duo-preview) separately.
The iPhone 17 Pro and iPad Pro 11-inch M5 profiles remain on 26.3.
The dedicated Duo uses 27.3. Repeat the fold sequence with a second client
once sync is available. Keep minimum OS testing separate from the Swift sample.

#### Shared components after connected Todos

The [private Exact 3 design system](./controls.md) is shared by Todos, Notes and the [CRM pilot](./crm.md).
The browser gets its own presentation while the product actions and accessible
names stay in Contract. Test the catalog with `pnpm nx run @vx/native:test-catalog`
and `pnpm nx run @vx/native:test-catalog-mac`. The `test-web` and `test-mac`
aliases on the package still exercise the Notes integration.

The [Exact 2 control file](../../../packages/vx/native/index.contract) and
[legacy catalog](../../../packages/vx/native/catalog/app.test.contract.template)
remain available for rollback through `@vx/native/exact2` and
`pnpm nx run @vx/native:exact2-test-mac`. Keep the React package aliases
independent of the native renderer and review any public API separately.

### 5. Add a connected Todo variant

Keep the existing in-memory smoke tests. Implement the
[connected variant](./connected-todos.md) in three steps.

1. **Service team** — Specify the Go API in OpenAPI, generate TypeScript
   bindings and prove retries, pagination and workspace isolation with test data.
2. **Product team** — Move queue and merge rules to `@vx/todos`.
   Check [stale drafts](./connected-todos.md#stale-drafts-in-the-original-web-and-swift-references)
   and [rejected writes](./connected-todos.md#review-a-rejected-change) on both clients.
3. **Platform team** — Run the production PWA and a dedicated native build
   against the same test workspace. Keep Native Go previews on synthetic
   data. Verify offline restart, lost acknowledgements and cross-client edits.

Keep the first implementation product-local. Extract common sync machinery
into `packages/vx/core/` only after a second product exercises the same rules.

**Exit when** a change made on web appears on a second device, a retry cannot
create a duplicate, a stale update cannot silently overwrite another edit,
and a user outside the workspace cannot read or change its tasks.

### 6. Compare Compose with stock Exact

The platform team starts with one hosted control. Then compare a form and a long, searchable list
with the stock Android UI on the same devices and release builds. Exercise keyboard
composition, paste, focus, rotation, process restoration, TalkBack and predictive
Back. Measure the phase 1 metrics and count platform-specific exceptions.

**Decision.** Promote a Compose presenter only if it improves the documented
control gaps, meets the performance budgets, passes the same behavior tests and
survives an Exact upgrade. Otherwise keep stock Exact with targeted Kotlin
extensions. Record the result before committing the portfolio to a renderer fork.

### 7. Pilot a second SaaS product and automate project creation

The [shared Reminders pilot](./reminders.md) now runs as a generated
Native Go preview and as standalone connected clients. The Mac, iPhone,
iPad, Duo and Android checks use synthetic owner, editor and viewer access.
They cover stale edits and cold retries against Go. The preview covers live
layout changes without storage or network permissions. Use the
[connected workflow](./connected-mobile.md) for the standalone builds.

Use Apple Reminders as
a behavioral reference for lists, quick entry, notes, dates and keyboard
interaction. Keep the product's own visual identity and native controls.

- Start with a personal list, then share it with another workspace member.
  Verify owner, editor and viewer actions in the UI and at the Go service.
- Test all-day and timed reminders, time zone changes, repeat completion,
  overdue items, search and filtering. A retry must create at most one next
  occurrence. Keep undated items out of overdue counts.
- Open the same item by deep link and from a list. Preserve an unsaved
  note across resizing, rotation and Duo transitions. Exercise offline
  conflicts, revoked membership and keyboard navigation.
- Keep OS notification delivery and permission tests on dedicated builds.
  Record hardware verification separately when devices are available.

Use [`@vx-cli/native:app`](./internal-preview.md#create-a-native-product)
for the pilot. Run `pnpm nx run native-go:test-generator` after CLI changes.
The [generated app checks](#first-checkpoint-for-generated-apps) establish
the starting point. The pilot also needs its own dedicated release build.

**Exit when** another team can generate, test and release a clean project without
copying Todo fixtures, maintaining a renderer or duplicating business rules.
Rerun the generator and verify that product-owned files and identities survive.
Check that each release artifact excludes Native Go and development credentials.

### 8. Verify a paired product

[Notes](./notes.md) exercises a third product key with a paired generator,
shared tests and independent device stores. The two clients share the edit
rules. Product code owns the data and the host owns storage access. Native Go
must keep its disposable adapter and issue no database or network grants.
The [Exact 3 Notes rehearsal](./exact/notes.md) now checks the same
product rules with a new local web and macOS host. Keep its results
separate from standalone mobile builds and preview kit validation.

The [frontend QA baseline](https://github.com/vezham-labs/vx-fe-exact/actions/runs/50401898410)
passed all seven checks before the Notes integration.
[Notes at `58172f6`](https://github.com/vezham-labs/vx-fe-exact/actions/runs/50409196831)
also passed all seven checks, including both browser projects. Fallow reported
91.7 for maintainability and React Doctor scored 100. See the
[local verification record](./notes.md#verification-on-19-december-2026)
for the separate browser, macOS and simulator results. The
[macOS benchmark](./notes.md#measure-the-macos-client) records six runs
with 1,000 notes after the list began mounting only nearby rows.

On 20 December 2026 the uncached local Nx audit passed on the changes
in `8a67d9b`. Fallow scored 92.3 for average maintainability across 203 files.
Its separate overall health score was 80.4. React Doctor scored 100.
The [three indirect references](../audits.md#review-native-findings) were
verified against the Contract files and the staged macOS kit. These results
are separate from the published GitHub QA run above.

On 23 December 2026 the uncached local audit including the new web
identity check passed. Fallow averaged 92.2 for maintainability and
React Doctor scored 100. Overall health was 81.4 (informational).
The same three indirect references remained. The
[product inventory](./compatibility.md#check-the-product-inventory)
and all 55 Native Go host tests passed in sequence.

The [standalone Notes checks](./notes.md#verify-standalone-mobile-storage)
now cover a process restart. In a clean source export without installed
web dependencies, all 29 mobile tooling tests passed and the compiled
Todos and Notes suites matched the workspace outputs byte for byte.
[Both Mac suites](./ios-builds.md#rehearse-both-suites-on-macos) passed
twice. Native Go switching, controls and Reminders also passed on macOS.
The uncached audit at `eb71415` passed with 92.1 maintainability, 81.6
overall health (informational) and 100 from React Doctor. All 33 release
tests passed. Standalone builds and four SQLite results are still required.

The [lab capacity check](./internal-preview.md#working-alongside-another-apple-simulator)
now checks the real user process count before launch. All 56 Native Go
host tests passed. The local audit at `4a4acda` reported 92.1 maintainability
and 100 from React Doctor. The three indirect references remained.

On 26 December 2026 [Live Notes](./notes.md#live-notes-on-26-december-2026)
passed all 16 revisions on iPhone, iPad, Duo and Android after `c189c04`
kept Save visible when refolding Duo. The [report replay](./notes.md#replay-the-four-reports)
passed against the installed kits and the two edited source files. All 57
Native Go host tests and both affected lint targets passed. The
uncached audit at `5b68a72` reported 92.1 for Fallow maintainability,
81.6 for overall health (informational) and 100 from React Doctor.
The [same three indirect references](../audits.md#review-native-findings) remained.

The [standalone Android runner](./android.md#run-standalone-apps-on-the-mini)
at `bd14711` passed both suites in a Mac rehearsal, including two
different Notes process IDs. All 32 native tooling tests passed. The
eight Android checks also passed in a clean source export without an
installed frontend workspace. The uncached local audit reported 92.0
for maintainability, 81.7 for overall health (informational) and 100
from React Doctor. Keep the Android result open until the
mini verifies the corresponding APK and reports emulator shutdown.

### 9. Verify signed-in workspaces

The [Apple account packaging check](./connected-todos.md#prepare-a-standalone-apple-account-build)
at `a5445a2f` covered an unsigned Mac release with the system host, its
matching symbols and a separate iOS development plan. All 159 release
tests passed. The pinned iOS direct release route needs an app-specific
catalogue link. Keep the iOS binary, signed-app access, deployed sign-in
and independent builds open. Continue using disposable identities in
Native Go.

The [three-client workspace check](./connected-todos.md#verify-one-workspace-across-web-apple-and-android)
passed at `554e5e0e` with Go `1e56b85` and a disposable issuer. Chromium,
Swift on macOS and Kotlin on the JVM converged at revision 3. Downgrading
an editor blocked both native clients. Replaying a lost acknowledgement
after restart produced one change. Before rollout, verify the same user
maps to one account across the three real registrations, check revocation
against the deployed API and repeat recovery with signed apps.

The [standalone Android provider](./connected-todos.md#verify-standalone-android-sign-in)
at `064b1c4a` passed two Contract cases and the JVM tests at `3d452169`
against Go `11edaa0`. Android and Apple providers now share issuer,
workspace isolation and recovery tests. The Android replay produced
one change from the original and the restored copy. The [Go fix](./connected-todos.md#concurrent-first-sign-in)
removed an intermittent first-login denial in the two-process test.
All 152 release tests passed. Check a packaged Android app with the system browser,
Keystore, real network policy and activity recreation before counting
this toward device readiness.

The [standalone Apple database](./connected-todos.md#verify-standalone-apple-databases)
at `0cc33389` separates environments, accounts and workspaces. The
[recovery suite](../../tools/native/host-tests/account-recovery.mjs) at
`c35c69d3` preserved a queued edit through a schema rollback and upgrade.
Two copies replayed the same operation with one server change on Go
`76808d1`. Check the signed container, lock behavior, data retention,
backup policy and an actual binary downgrade separately.

The [Apple credential store](./connected-todos.md#verify-apple-credential-storage)
at `01c78e13` linked on macOS and iOS Simulator. Local tests at `832771e5`
with Go `76808d1` covered two modules, a locked store, failed writes,
deletion errors and unattended expiry. AppKit again passed 88 steps
across 11 launches with test storage. Verify the system sheet, the
provisioned Keychain, retained local data, Android credential storage
and an approved tenant before closing v0.9.

The [Apple workspace screen](./connected-todos.md#exercise-the-apple-workspace-screen)
at `bacf5124` passed 88 steps in 11 AppKit launches with a disposable
issuer and Go `76808d1`. The account now comes from the provider.
The tests covered switching users in one window, expiry, retry and
an outage during sign-out. Both Apple targets passed two Contract
cases each. The 151 release tests at `f1165ae9` include Apple source
reproducibility. Packaged mobile verification and independent binaries
remain open.

The [standalone Apple sign-in check](./connected-todos.md#check-the-standalone-apple-sign-in-adapter)
passed locally on 29 December 2026 with `98d88c1a` and Go `76808d1`.
The macOS process used a synthetic browser callback and memory-only
credentials. The existing TypeScript sync loop recovered one queued
edit for its owner after revocation and restart. Sign-out canceled a
pending read even while the issuer was still checking access.
That earlier iOS result covered linking only. Next, test a provisioned standalone
app with the actual sign-in sheet and an approved tenant. Keep the
Android system integration and signed release checks open.

On 29 December 2026, [idle access checks](./connected-todos.md#idle-workspace-access)
at `76f58f7d` closed a downgraded editor and hid a removed reader.
[Two local web builds](./web-release.md#local-comparison-after-the-workspace-access-change)
matched the tested pages. The issuer and accounts were local.

On 29 December 2026 React `e5d8315a` and Go `f4cd990` passed the
[provider logout checks](./connected-todos.md#verify-provider-logout).
The synthetic issuer ended one session, then all sessions belonging to
one user. Another user stayed signed in. Repeated delivery across a Go
restart left a fresh login intact. The queued edit reached SQLite once.
Verify the actual provider's registration and delivery before rollout.

The [Exact 3 host checks](./exact/connected-todos.md#go-service-compatibility-on-29-december-2026)
used temporary tickets with the same Go executable. They cover the
workspace API and offline recovery with disposable identities.

React `9bb5b8d8` and Go `5c7cff5` passed the local reader checks on
29 December 2026. A downgrade during offline editing blocked the next
upload. The reader saw only the server list, and the original edit
remained queued. Reader accessibility passed at 320 and 1366 pixels
in light and dark mode. Roll out the Go role header before the web app.

On 29 December 2026 React `9a4e5324` and Go `b7f656f`
passed the [OpenID Connect rehearsal](./connected-todos.md#verify-the-go-sign-in-flow)
using an isolated test issuer. A short session expired while the editor
was offline. A restored account retried a pending change without a
duplicate. Go rejected eight invalid or unassigned logins.
Keep the real tenant, deployed authorization, native credential storage
and signed-in mobile coverage open. The test covers React and the Go API.
Native Go remains session-only and receives no credentials.

On 29 December 2026 the [React account checks](./connected-todos.md#check-a-browser-session-with-the-go-api)
at `3cf64203` passed with a local account server and Go test identities.
The browser kept a pending write with its owner after another login.
Both the default and origin-specific builds passed. Verify the deployed
account server and native secure storage before closing this phase.

On 29 December 2026 the [local Go deadline checks](./connected-todos.md#local-ticket-expiry)
passed with the broker, shared TypeScript client, React rollback and
a retained Exact 3 Mac client. The earlier simulator results used the
previous API. Keep the new API pairing separate until the mobile rerun.
Real identity, credential storage and access to a test tenant remain open.

The [Todo isolation tests](./connected-todos.md#workspace-isolation-proof)
cover account binding, client expiry, revocation and interrupted writes
against a local Go service. The [browser and macOS test](./connected-todos.md#exercise-disposable-identities-on-web-and-macos)
also passed on 23 December with two accounts, two workspaces, three separate
local snapshots per platform and a shared change after restart. Three
[offline recovery runs](./connected-todos.md#measure-offline-catch-up)
also passed with 101 queued changes across the two clients. The new
[simulator scenario](./connected-mobile.md#rehearse-the-todos-scenario-on-macos)
passed on macOS. Production sign-in and the four mobile session checks
remain open. Require [current build evidence](./connected-mobile.md#check-the-four-reports)
before crediting the mobile results.

On 23 December 2026 revision `ec80f6f` passed 55 Native Go host tests, 22
native tooling tests and 33 release tests. The uncached audit reported
92.1 for Fallow maintainability, 81.5 for overall health (informational)
and 100 for React Doctor. The three indirect references remained. The
[report verifier](./connected-mobile.md#check-the-four-reports) rejected
the December 17 kit because the connected sources had changed.

On 26 December 2026 revision `6d4b368` passed 35 shared Todos tests,
both Go integration suites, seven browser scenarios, the signed-in web
and Mac checks, and all 11 Mac rollback checks. The [conflict review](./connected-todos.md#review-a-rejected-change)
now covers offline deletions. All nine Todos scenarios passed across five
launches on macOS. All 32 native tooling tests passed. The four current
mobile reports must cover [56 scenario groups across 40 launches](./connected-mobile.md#check-the-four-reports)
for Todos and Reminders together. The installed Native Go previews do
not exercise those standalone storage and networking permissions.

The [signed-in rollback](./connected-todos.md#recover-a-signed-in-workspace)
passed with a queued edit on web and Mac. The uncached audit reported
92.1 for maintainability, 85 for overall health (informational) and 100
from React Doctor. The [three indirect references](../audits.md#review-native-findings)
remained.

On 28 December 2026 the [Exact 3 workspace rehearsal](./exact/connected-todos.md#signed-in-workspace-recovery)
passed on web and macOS. Alice and Bob used short-lived local sessions.
Sign-out during an accepted write left the pending operation with its
owner. Both clients required sign-in after a restart and preserved queued
edits across rollback. The [two-account handoff](./exact/connected-todos.md#two-accounts-across-mac-and-web)
also recovered a pending Mac edit and an offline browser draft through
one SQLite rollback. Go recorded one change per operation and one
receipt per owner. This evidence covers the pinned local Go fixture.

The [invalid first page check](./exact/connected-todos.md#validate-access-before-showing-cached-tasks)
passed in Exact 3 on web and optimized macOS, and in React after rollback.
A malformed read left the owner signed out with the private queue intact.
A mismatched write receipt also kept the original operation pending in the
shared client tests.

On 28 December 2026 the [queue integrity checks](./exact/connected-todos.md#duplicate-operation-recovery-on-28-december-2026)
at `106f0d33` passed for React, Exact web and optimized macOS. The web
clients left damaged records intact and sent no API requests for those
cases. The [Mac rollback run](./exact/mac-release.md#todos-queue-integrity)
passed 166 steps across 30 launches. These runs used disposable data.

At `66d3ba03` the [React sign-in checks](./connected-todos.md#leave-during-sign-in)
verified that leaving North during sign-in released its grant and
preserved the next South draft. The [updated handoff](./exact/connected-todos.md#repeat-the-handoff-after-a-sign-in-change)
passed all 23 migration and recovery tests, 13 Exact web checks, the
signed-in PWA rollback and 166 optimized Mac steps across 30 launches.
These checks used local identities and the archived Mac binary.

At `1355fc18` the [interrupted conversion test](./exact/connected-todos.md#recover-after-the-converter-stops)
stopped a converter immediately after it published a SQLite file.
Both web and macOS recovered a rollback and a subsequent upgrade.
The original files stayed intact. A lost acknowledgement caused one
retry with the same operation ID and no duplicate change.

At `d766130d` the [delayed sync checks](./connected-todos.md#when-access-ends-during-sync)
confirmed that an upload finishing after expiry never reached Go.
The [web and Mac replay](./exact/connected-todos.md#recheck-access-during-sync)
preserved pending edits across rollback. Repeat the timing cases with
the real identity provider before closing v0.9.

On 28 December 2026 the [workspace contract checks](./connected-todos.md#verify-the-go-workspace-contract)
at `8733be38` matched the Go schema at `436aef2` without changing the
shared client. The frontend QA command in `09a16be8` passed locally
with the backend path unavailable. Both local Go suites and 44 shared
tests passed. The signed-in test also covered the title limit and
a two-page feed of 101 changes. [Hosted QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52304124788)
passed on `50372792`. The [mobile recovery checks](./exact/mobile-lab.md#hosted-recovery-totals)
also passed with the local Go fixture. Real tenant sign-in, secure
credential storage and authorization against the deployed API remain open.

Keep generating clients from the Go API schema. Before v0.9 closes, use
the real Vezham sign-in flow against a test tenant. Store tokens in the platform
credential store. Scope the data store, cursors and pending operations to
the signed-in account and workspace. Stop the old sync worker before
switching accounts. Test expired credentials, revoked membership, retries
after a lost response and a pending edit during a workspace switch.
Require server-side authorization for every read and write. Record evidence
for both clients with disposable data. Keep credentials out of Native Go.

### 10. Release and roll back the first cohort

On 31 December 2026 the [Go upgrade and rollback](./service-recovery.md) passed with two identical local builds at `bfcccf6`. The earlier service requires its own grants file. The [CRM replay test](./connected-crm.md#lost-acknowledgement-with-another-editor) at `fbbe3428` covered a lost acknowledgement followed by another editor's update on web and macOS.

A second [CRM verification](./connected-crm.md#contract-and-retry-verification) used Go `04cbfb0`. The recovery check now requires both reviewed schemas. Web and macOS passed with the shared generated types. The [CRM mobile rerun](./connected-crm.md#connected-mobile-rerun) passed on the same Go revision using short-lived grants.

For v1.0, build twice from the same reviewed commit and pinned toolchains.
Compare normalized manifests, dependencies and unsigned payloads. Record
cold start, large-list scrolling, editor input latency, peak memory and
offline catch-up against agreed budgets on each supported platform.
Rehearse a rollback to a known-good build with an upgraded local database
and an unsent edit. Verify the edit survives and cannot sync twice.
Hold the first cohort until the owner has accepted the evidence, the
compatibility matrix and the restore procedure.

Keep the [pilot compatibility matrix](./compatibility.md) current for Native Go,
Vezham Native SDK, Exact, the CLI, renderer, UI packages and Apple and Android
toolchains. Publish it with the approved builds. Inventory
each product's owner, app IDs, native capabilities, required runtime, preview
method, last verified build and rollback version. Start with Todos and the pilot,
then onboard groups with similar capabilities. Leave specialized products on
dedicated central builds where needed. Use the [release handbook](../release.md)
for `canary`, `beta` and `stable` channels.

For each new product, map `apps/<product>-native` to its own
`packages/vx/products/<product>` and include both in the Nx input graph.
Review its permissions and runtime requirements before enabling previews.
Run affected product suites on source changes. For a shared host upgrade,
run the switching suite and each compatible product's smoke test. Keep products
that need new entitlements or independent storage on dedicated central builds.

Before admitting a cohort, run the simulator matrix against the shared
host and each product's smoke tests against its pinned runtime. Record
the maximum supported SDK version and rollback build for each product.

**Expand when** the current group meets the agreed preview and build budgets,
passes its release checks and has rehearsed rollback. On regression, pause
promotion, restore the last compatible package and renderer set, and verify it
against the current service. Keep previous API versions usable while installed
clients migrate.

### Local pilot checks on 31 December 2026

At `fbbe3428`, two [web builds](./web-release.md#local-check-on-31-december-2026)
matched after timestamp normalization. Two [unsigned Mac builds](./exact/mac-release.md#repeated-local-builds-on-31-december-2026)
per pilot matched and passed 478 recovery steps across 84 launches.
The same Mac ran the measurements below after compilation, using
[Go `bfcccf6`](./service-recovery.md). The medians describe this machine
with synthetic data.

| App   | Mac first edit | React editor ready | Exact 3 web editor ready |
| ----- | -------------: | -----------------: | -----------------------: |
| Todos |       238.9 ms |         1,376.2 ms |                 989.6 ms |
| Notes |       274.7 ms |         1,400.1 ms |                 969.7 ms |

The [24 Mac probes](./exact/measure-mac-start.md#optimized-startup-on-28-december-2026)
check the first value in an edited control. The [16 web launches](./exact/measure-web-start.md)
time from launching a fresh Chrome process until the field is editable.
The endpoints differ. Compare each series with its own baseline.

All three [1,000-task runs](./exact/measure-web-list.md) recovered an offline
edit after losing its acknowledgement. Initial sync took 846 ms and catch-up
took 2,097 ms. Median input p95 was 28.3 ms and scroll p95 was 33.5 ms.
The private report index is
`dist/release/fbbe3428c0c0b0819ad08b382ce7b969d2e13c41/workspace-review/summary.json`.
Independent CI builds, an approved sign-in tenant and product-owner
budgets remain open.

### Local checks with Go `04cbfb0`

On 31 December 2026 the clean checkout at `2d87412b` used the verified
[Go candidate](./service-recovery.md#local-evidence-on-31-december-2026)
and the two [retained Mac apps](./exact/mac-release.md#recovery-with-go-04cbfb0)
from `fbbe3428`. The 42 recovery launches passed 239 steps. The Mac runs
used temporary copies of those apps. The current React builds matched
both earlier normalized web digests. All 56 production page scans passed
with zero violations, incomplete rules or horizontal overflow.

The Exact 3 browser tests passed 15 Todos and five Notes checks, including
interrupted SQLite migration, account isolation, rollback, re-upgrade and
preserving competing notebook drafts. The measurements below use the
same Go executable for Todos. Notes keeps a local notebook.

| App   | Mac first verified edit | React editor ready | Exact 3 web editor ready |
| ----- | ----------------------: | -----------------: | -----------------------: |
| Todos |                250.3 ms |         1,464.1 ms |                 909.8 ms |
| Notes |                279.2 ms |         1,350.6 ms |                 846.8 ms |

The [24 Mac launches](./exact/measure-mac-start.md#local-results-with-go-04cbfb0)
and [16 browser launches](./exact/measure-web-start.md#measure-the-first-web-visit)
give four observations per client and checkpoint. Each browser editor
also accepted 20 edits. The Mac times include the first edit. The web
times end when the editor becomes usable.

Three [1,000-task runs](./exact/measure-web-list.md) each recovered a
dropped acknowledgement and verified exactly one receipt per edit.
Median initial sync took 903 ms and catch-up took 2,100 ms. Median typing
p95 was 29.3 ms and scrolling p95 was 33.5 ms. The median of the largest
Chrome memory samples was 1,091 MiB across the process tree, which can
count shared pages more than once.

The private report index is
`dist/release/2d87412beea098f47a9db5ffbd4995eb497e1bdb/current-service/summary.json`.
Its SHA-256 is `3934ee9abf01d2af9d3031f7c107f1b33f77df7d796b9ba56e402696e8a06ced`.
Independent builds, a real tenant, signed rollback and owner-approved
performance budgets remain open. Keep the first cohort on hold.

The [CRM follow-up](./connected-crm.md#local-verification-on-31-december-2026)
covers browser recovery, workspace changes during sign-in, the local
audit and the refreshed simulator kit.

### Three web products and signed-in recovery

At `fac21032` two [local web builds](./web-release.md#three-product-web-comparison)
on the same Mac matched across all 190 files after route timestamp
normalization. The verifier checked 56 browser states for each build.
At `f16bdd70` the [CRM browser rehearsal](./service-recovery.md#recover-a-signed-in-crm-draft)
preserved one private draft through two Go downgrades and a lost reply.
At `1c38b305` the [Mac rehearsal](./service-recovery.md#recover-a-draft-in-the-mac-app)
also passed both downgrades, account isolation, revocation and retry.
The launcher supplied a local issuer token. Platform sign-in remains open.

Keep the three-product comparison separate from the older two-product
hosted results. Independent builds of this revision remain open.

The [connected CRM mobile rerun](./connected-crm.md#connected-mobile-rerun)
passed all 16 checks on iPhone, iPad, Duo and Android against Go
`04cbfb0`. Mobile covered draft recovery, a competing edit, sync and
reader access. Web and macOS also exercised a lost acknowledgement.

### Exact 3 performance evidence

At `918fe437`, [16 fresh browser sessions](./exact/measure-web-start.md#first-visits-after-the-workspace-access-change)
covered React and Exact 3. Both React sites matched their hosted builds.
Separate [optimized startup checks](./exact/measure-mac-start.md#measure-an-archived-app-with-a-newer-go-service)
at `ed161a21` covered 48 Mac launches with Go `1e56b85`. The same
archives and service produced different timings under variable load.
Use representative machines and agree on budgets before rollout.

On 28 December 2026 [six local runs](./exact/measure-todos.md) covered
connected Todos before and after virtualizing the list. Both clients
recovered 101 queued edits without duplicate writes and displayed all
1,000 tasks across the scroll range. On Mac, median time to fetch and
display another 899 tasks fell from 4,594 to 326 ms. The p95 for large
scroll commands increased on the development build.

At `6dfc7a9` [three optimized runs](./exact/measure-todos.md#optimized-results-on-28-december-2026)
recovered all 101 edits and reached 1,000 tasks on web and Mac. The Mac
script reached the last task with 880-point scrolls. A separate check
of that app passed 163 recovery steps across 29 launches. These timings
cover host dispatch on Mac. Trace ordinary scrolling through display
and agree on budgets before approving a cohort.

After enabling [snapshot checks](./exact/measure-todos.md#after-enabling-snapshot-checks),
the median nine-page pull measured 152 ms on web and 956 ms on Mac.
Both hosts passed the same three recovery samples.

On 28 December 2026 [Notes measurements](./exact/measure-notes.md)
at `0dc8543` covered three 1,000-note runs each in Chromium and on the
optimized Mac client. Both hosts retained every note after saving and
reopening. Mac timings cover host dispatch.

At `d3696918` the [first web visit](./exact/measure-web-start.md) check
opened 16 new Chrome processes across Todos and Notes. Each client
accepted typing in a fresh profile.

On 29 December 2026 the [React Todos editor](./exact/measure-web-list.md)
recovered the offline edit exactly once in all 12 runs with 1,000 tasks.
In alternating runs the median typing p95 fell from 359.9 to 32.2 ms
with the revised editor. The first batch's slower sync did not
repeat. Both the anonymous and signed-in rollback checks passed.

On 29 December 2026 the [React Notes search comparison](./notes.md#search-with-a-full-notebook-on-29-december-2026)
at `99bf1d71` reduced median search p95 from 133.85 to 21.15 ms for
a query matching all 1,000 notes. All eight comparison runs reopened
the saved notebook without losing an item or repeating the write.
Both hosted web samples matched the local production files. The
[Mac archive probes](./exact/measure-mac-start.md#repeat-at-the-notes-search-revision)
used the same public revision to verify the earlier optimized apps.

At `e8397d25` the [first Mac edit](./exact/measure-mac-start.md) check
verified 160 text updates across eight fresh development processes.
Median time from launch to the first confirmed edit was
328 ms for Todos and 402 ms for Notes.
The [optimized Mac probes](./exact/measure-mac-start.md#optimized-startup-on-28-december-2026)
also passed two sets of 24 launches using the archived release builds.
First-edit medians varied between runs. Measure physical input through
display and mobile performance before agreeing on release limits.

#### Large lists with the current Go fixture on 30 December 2026

At `0d3f6573` the Exact web clients and two retained Mac apps from
`cdaa956d` completed three 1,000-item samples each on one development
Mac. The [Todos run](./exact/measure-todos.md#optimized-results-on-28-december-2026)
used the Go binary from the [compatibility check](./exact/measure-mac-start.md#measure-an-archived-app-with-a-newer-go-service).
Each round recovered 68 browser writes and 33 Mac writes once, then both
clients loaded nine pages to reach 1,000 tasks. Both [Notes clients](./exact/measure-notes.md#workload-and-correctness)
saved, reopened and checked the full notebook. The archive digests and
recovery receipts matched before and after measurement.

| Measurement                                       |   Median |
| ------------------------------------------------- | -------: |
| Todos browser replay of 68 writes                 |   859 ms |
| Todos Mac replay of 33 writes across two launches | 2,310 ms |
| Todos browser fetch of nine pages                 |   208 ms |
| Todos Mac fetch of nine pages including launch    | 2,056 ms |
| Notes browser readiness                           | 220.1 ms |
| Notes Mac first frame                             | 542.3 ms |

The Mac nine-page fetch ranged from 1,000 to 3,081 ms. Repeat on an
idle host before attributing that variation to the service or setting a
budget. These measurements reuse the original Mac binaries. They cannot
supply another compilation or evidence of physical input latency.

Retain `dist/release/0d3f6573e6ab32bfdbbf96fff14ad606abde8479/large-pilots`
privately. Verify `SHA256SUMS` there with `shasum -a 256 -c SHA256SUMS`.
The SHA-256 of `summary.json` is
`aa5e1a19fea81b62a5e296b253e0b9f8919d81da406c49e9fe7c844b678f7172`.

#### Full list recovery on 31 December 2026

Harness `9eae2386` ran the [Todos retry test](./exact/measure-todos.md#retry-the-last-task-on-a-full-list)
and [Notes workload](./exact/measure-notes.md#reuse-an-existing-mac-archive)
three times each with Chromium and the retained `fbbe3428` Mac apps.
The original unsigned files matched after the runs. Todos used Go
`04cbfb0`. Notes kept a separate local notebook.

Each Todos run recovered 101 queued edits and then reached 1,000 tasks
on both clients. After the last task was marked complete, Go saved the
change but the Mac received a 503. The browser saw the completed task
before the Mac retried and deleted it. Both clients finished with 999
tasks left at revision 1,002. Three requests produced two changes and
two receipts, including after one more restart and sync. Both Notes
clients reopened all 1,000 notes with only the intended edit.

| Median across three runs |          Exact 3 web |          Optimized Mac |
| ------------------------ | -------------------: | ---------------------: |
| Todos offline replay     | 613 ms for 68 writes | 1,565 ms for 33 writes |
| Todos nine-page pull     |               147 ms |                 987 ms |
| Todos input p95          |              28.2 ms |               0.026 ms |
| Notes input p95          |              28.3 ms |               0.012 ms |
| Todos memory             |            761.9 MiB |               82.1 MiB |
| Notes memory             |            771.2 MiB |              107.1 MiB |

Mac replay includes two launches. Web input waits for two animation
frames. Mac input measures host dispatch. Browser memory sums sampled
processes and can count shared pages twice. Mac memory is the largest
process high-water mark in the sample. Compare each metric with the
same workload on the same platform. Physical input latency, independent
hosts and owner-approved budgets remain open.

The private reports are in
`dist/release/9eae2386ae9b8f44afa1ab407eaa3da2f586a7b8/large-pilots/`.
Run `shasum -a 256 -c SHA256SUMS` there and compare `summary.json`
against `cd6f113a3c563240bac6d1b62f316d3f5dd167624a2d90e1bdd5e856023c739a`.

### Notes simulator preparation

On 28 December 2026 the [standalone mobile checks](./exact/mobile-lab.md#hosted-recovery-totals)
passed on all four targets. The [42 additional simulator launches](./exact/measure-ios-start.md)
measured time to the first display-link target and sampled RSS for
both products. The two completed Duo Notes series started in 1,657 ms
and 3,096 ms. The earlier 7,955 ms observation remains an outlier.
The [Android timing runs](./exact/measure-android-start.md) used these
same hosted Android kits for 12 cold starts and verified each local store
after closing the app. Keep all 54 timing launches separate from the
44 mobile recovery launches and the two fold checks. Use an idle host
and trace input through presentation before setting budgets.

On 29 December 2026 [mobile draft checks](./exact/mobile-drafts.md) passed
three times per product on iPhone 17 Pro, iPad Pro, the dedicated Duo and
Android 16. All 24 launches retained the unsaved text while open and left
SQLite unchanged after close. Six separate iPhone launches verified the
portable lab collector. XCTest and ADB measure different automation intervals.
Keep key-to-display latency, scrolling, peak memory and budget approval open.

The [closed-copy check](./exact/mobile-lab.md#rehearse-notes-with-closed-sqlite-copies)
passed 30 steps across five AppKit launches on the development client.
The same five checkpoints passed on the JVM and in Swift on macOS.
Both Apple providers linked for arm64 iOS Simulator at `b2af5cf2`.
Use the [iOS Simulator session](./exact/mobile-lab.md#verify-the-installed-notes-app-on-ios-simulator)
and repeat the checkpoints with each standalone mobile build.
Record the UI checks, OS and build digest separately for each target.

### Optimized Mac rollback

On 29 December 2026, the original Todos and Notes replays repeated 239
steps across 42 launches. A [separate compatibility test](./exact/mac-release.md#test-the-archived-client-against-a-newer-go-service)
at `467efd15` verified the archived Todos app with Go `1e56b85`.
All 166 steps matched. Both checks used one Mac and local accounts.

On 28 December 2026 [two clean optimized Todos builds](./exact/mac-release.md#two-clean-builds-with-rollback)
at `03081bc` matched all five unsigned app files, including the arm64
executable. Both temporary ad hoc copies passed 133 steps across 22
launches on this Mac. Use the [release recovery target](./exact/mac-release.md#rehearse-a-todos-release-rollback)
to repeat the checks. Independent builds and distribution approval remain open.

The [two clean Notes builds](./exact/mac-release.md#two-clean-notes-builds)
at `ba7ef17` matched on the same Mac. Each passed 73 steps across
12 launches, including rollback of an interrupted schema upgrade.
Use the [Notes recovery target](./exact/mac-release.md#rehearse-a-notes-release-rollback)
to repeat it. Keep local evidence separate from the independent runners.

On 28 December 2026 the [local replay target](./exact/mac-release.md#replay-a-local-rollback-without-compiling)
at `a04b7b5b` passed the full Todos rollback with the `106f0d33` app.
The [browser transfer tests](./exact/connected-todos.md#check-a-browser-transfer)
also verified that a failed import leaves both workspaces untouched.
The [current Notes web checks](./exact/notes.md#current-header-check)
passed. The archived Mac app failed the source check before launch,
and a fresh compilation stopped for disk space. The current development
app passed all 73 steps at `9447766a`. The new optimized Notes build
at `69a18011` then passed all 73 steps. [Replays on the published revision](./exact/mac-release.md#current-notes-header-and-both-optimized-mac-replays)
passed 239 steps across 42 launches on one Mac.

The [protected Notes workflow](./exact/mac-release.md#compare-two-builds-and-test-recovery-on-the-first)
pairs an optimized recovery run and a second independent build of the
same revision. The local check exercised the archived optimized app.
Require a matching pair of hosted reports for the current revision
before accepting the hosted Notes rollback.

### Compare two GitHub Actions runners

For Exact 3, use the [unsigned Mac comparison](./exact/mac-release.md).
It checks the complete executable, resources and permissions for each
pilot. Keep the existing checks below for the three web products and the
pinned Exact 2 baseline.

After publishing a reviewed revision, use **Pilot reproducibility** on
`timeline`. Enter the full commit SHA and choose one target. The
[manual workflow](../../../.github/workflows/pilot-compare.yml) starts
two [independent jobs](../../../.github/workflows/pilot-sample.yml) and
requires both to succeed with the same nonempty digest. A skipped run
or a mismatched branch fails the comparison. Neither job publishes
packages, uses Apple signing material or contacts the simulator lab.

| Target                          | Compared inputs and outputs                                                                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                             | Frozen pnpm install, repository and installed lockfiles, Node version, app manifests and normalized production assets for Todos, Notes and CRM. The private HeroUI install token is limited to the web dependency step. |
| macOS, iOS Simulator or Android | Pinned Exact revision and dependency locks, runtime target, app identities, manifests and grants. Each runner compiles the standalone `app.plan`, `app.hbc`, `app.js` and `app.module.json` for both apps.              |

Use the [hosted build verifier](./hosted-builds.md) to retain and independently
check the GitHub reports for web, Exact 3 Mac and Exact 3 Android. Use the same
reviewed commit for all three comparisons.

For web, [verify both build reports](./web-release.md). Check the two
report hashes against the comparison summary and retain both JSON files.
A rerun must repeat both jobs in the same attempt. For the pinned native
baseline, inspect each sample's summary to compare component digests.
Retain the run ID, attempt, revision and target with the release evidence.
The comparison covers application payloads. Native host executables, signed
archives, installation, rollback and performance still need separate checks.
Keep the existing simulator build workflows for installable kits.
For a given channel, approve the exact revision only after all required
targets and the channel's rollback rehearsal have passed.

On 23 December 2026 the local checks compared eight Mac payload files
from the existing workspace and a fresh export of `caefc7c` on one machine.
All matched. The release tests rejected changed content, a different
revision, incorrect grants, missing products, skipped jobs and blank digests.
The same eight file checks passed again on `0cc77ca` after the Notes storage
changes. The local comparison used the same cached compiler for both copies.
Keep those older native checks separate from the Exact 3 comparisons.

### iOS device build comparison

Use the [combined Xcode Cloud comparison](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
for unsigned Mac and iOS builds within the included team hours.
[GitHub Intel](./exact/ios-archive.md) remains the iOS fallback.
Keep simulator observations, signed-app access and rollback separate.

At `d49f2264` the [two-app comparison](./exact/ios-archive.md#verified-todos-and-notes-comparison-on-30-december-2026)
passed on two independent Intel Macs. Both standalone apps matched on
all ten files, file modes, executable UUID and toolchain. The verifier
confirmed both worker logs and the offline replay matched each digest.
A later [failed release summary](./hosted-builds.md#when-a-release-check-fails-on-the-same-commit)
blocked fresh verification. The diagnostic at `c24ca00e` matched the
earlier reports. The older result below covers Connected Todos only.

At `918fe437` the [unsigned iOS comparison](./exact/ios-archive.md#verified-ios-comparison-on-30-december-2026)
passed in one attempt. Two different Intel runners produced identical
arm64 Connected Todos app files. The local verifier matched the reports
to both jobs, the comparison and a clean export of the inputs. Keep
`ios-first.json`, `ios-second.json` and `verification.json` together.

### Android build comparison

The [Android release comparison](./exact/android-compare.md#verified-comparison-on-29-december-2026)
at `ca16eb36` and the [repeat at `918fe437`](./hosted-builds.md#workspace-access-revision)
matched all 11 APK members per product on independent GitHub runners.
Those builds included the Todos loopback provider. Keep the four reports
with their workflow, revision and attempt for historical review.

At `e0572a4d` the [standalone Android preflight](./exact/android-compare.md#local-checks-on-30-december-2026)
matched the inputs twice for Todos and Notes. Both the JVM recovery test
and the release suite passed. Require a new hosted pair for the account
host, then verify the system browser and Keystore with an approved tenant.
The emulator kits still exercise recovery with a separate build profile.

### Offline web pilot checks

Use the [home restart check](./web-release.md#reopen-the-home-screen-offline)
before distributing either Windows or Linux PWA. The local Chromium test
exercises offline edits and recovery from a rejected update. Keep hosted
installation and restore checks separate from this local result. Use
different retained Todos clients for the IndexedDB version 1 upgrade
and for [signed-in recovery](./connected-todos.md#recover-a-signed-in-workspace).
A client that already creates version 2 cannot prove the migration.

### Web build comparison

The [keyboard fixes](./web-release.md#keyboard-fixes-on-29-december-2026)
at `e236744b` passed 49 browser cases and repeat builds on independent
workers. The restored Todos client replayed its pending operation once.
Use the [Notes comparison](./notes.md#compare-two-notes-web-builds)
to check 1,000-note performance and restore compatibility.

Type-check before packaging. The React preset can copy existing Vite
output into the deployment directory. Keep declarations in `out-tsc/app`
and Vite assets under `.nitro/vite/public`. QA and the pre-version build
use `pnpm nx run @vx:@vx-ci/build` to set production mode and run
`node vx/tools/release/web-payload.mjs` after compilation. This checks each tracked
app that declares a `.output` build, rejects TypeScript declaration files,
declaration maps, compiler metadata, development code and links, and requires a nonempty
prerendered shell. It checks the compiled JavaScript identity against
each project's `core.id` in `vx.app.yaml` and prints raw and normalized
SHA-256 manifest digests.

Use `node vx/tools/release/pilot-sample.mjs web` after building all
three pilots. It pins the expected IDs to `vezham-crm`, `vezham-notes`
and `vezham-todos`. Keep `V_APP_ID` out of the Playwright project's `.env`. A nested preview inherits it and would package the test
project ID. The validator rejects a missing, mismatched or mixed ID. If the
bundler changes the format of this field, inspect its new representation
before updating the check.

On 28 December 2026 one Notes build contained `vezham-todos`. The pilot
check caught it. The exact cause remains unknown. Workspace QA now
rejects that case too. A clean production rebuild passed both checks.
All 79 release tests passed, including a two-project regression case.

On 23 December 2026 the check rejected an actual `notes-e2e` bundle.
After the fix, 14 Notes and 20 Todos browser cases passed. Both previews
matched the independent production-mode builds after normalizing route
times. The digests began with `8ef3d0313139` for Notes (46 files) and
`87c059033d23` for Todos (50 files). All 33 release tests passed.

On 26 December 2026 the Todos production build at `6d4b368` and a
fresh source export of that revision produced the same normalized digest
(`94bd0cae95a9`, 50 files). Both builds used the same Mac and installed
dependencies. The 11 web payload and pilot comparison tests passed.
The later hosted comparison used separate GitHub runners.

For release evidence, follow the [fresh checkout procedure](./web-release.md#rehearse-on-one-mac).
At `d5ae5114` both local builds matched the 96 normalized files from the
previous browser tests. On 28 December 2026 [two independent hosted builds](./web-release.md#verified-hosted-comparison-on-28-december-2026)
matched all 96 normalized files at `50372792`. Both downloaded report
hashes matched the job log.

At `7f248361` the [29 December comparison](./web-release.md#verified-hosted-comparison-on-29-december-2026)
matched both web products on separate GitHub runners. The normalized
Todos files matched the local build used for the editor measurements
and recovery checks.

For a quick comparison, run the following from the clean frontend root
with pinned tools and dependencies. Keep the two sets of assets and
`sample.json` files outside the project tree. These samples come from
one checkout. Use [the release procedure](./web-release.md#rehearse-on-one-mac)
for separate clean installs and build reports.

```sh
set -eu
umask 077
evidence=$(mktemp -d)
pnpm nx run-many -t typecheck -p crm,notes,todos --skipNxCache --parallel=1
export NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1
for run in first second
do
  pnpm nx run-many -t build -p crm,notes,todos --skipNxCache --parallel=1
  mkdir "$evidence/$run"
  node vx/tools/release/pilot-sample.mjs web > "$evidence/$run/sample.json"
  for app in crm notes todos
  do
    cp -R "apps/$app/.output/public" "$evidence/$run/$app"
  done
done
for app in crm notes todos
do
  node vx/tools/release/web-payload.mjs "$evidence/first/$app" "$evidence/second/$app"
done
echo "Pilot samples saved under $evidence"
```

Only the millisecond update time in prerendered TanStack route matches
is normalized in memory. Any changed script, filename or other HTML content
fails the comparison. On a mismatch compare the files and investigate the
build inputs before promotion. Retain the raw digests. A same-machine repeat
is preliminary evidence. Run the release check in two clean environments
using the same reviewed revision, lockfile and toolchain, then compare
native artifacts separately.

### Repeat builds after the queue fix

On 28 December 2026 two checkouts at `106f0d33` passed uncached
type checks and production web builds for Todos and Notes. The fresh
checkout used an offline frozen install with scripts disabled. Both
builds used the same prepared HeroUI Pro React files. The second
checkout matched all 538 package file hashes on the original Mac.

The combined normalized digest was
`6933fc7c125951ebb4fd5cd5dd59b5422c58bdf31c6523c903ab788c9d1e7fa1`.
The [web sampler](../../../vx/tools/release/pilot-sample.mjs) matched
the manifests and both lockfiles. The raw builds differed. Each pair
of normalized payloads matched.

| Product | Files | Normalized SHA-256                                                 |
| ------- | ----: | ------------------------------------------------------------------ |
| Todos   |    50 | `564e07810fd500f016d61b680d38996e2936ff44b24c8773c34d3cc8968c4da1` |
| Notes   |    46 | `77174a6e276bf0819ef8a9021126a35a291a73e49bb6f364d98679f73f4c34ae` |

The [signed-in PWA rollback](./connected-todos.md#recover-a-signed-in-workspace)
used `4ee77cd` as the previous release. The test verified which service worker
and route were running during each switch. An offline edit stayed private.
The restored client retried its original operation ID after a lost response.
Upgrading again sent no duplicate. The ignored reports are `first.json`,
`second.json` and `restore.json` under `dist/release/<full-commit>/web/`.

At `837e4f68` React kept unsaved text available to copy after a
storage failure. Both checkouts passed the same uncached type checks
and web builds again. The temporary checkout reused a frozen install
after both lockfiles matched. All 538 prepared dependency files matched.
Notes kept its normalized digest. The new Todos digest was
`2c25270490023e581bcca1d76ddc6b661257f76b69ecc4329d9ccf6e22a96157`.
The signed-in browser rollback passed all three checks against the
same `4ee77cd` release. The workspace audit reported zero errors and
zero warnings.

The [optimized Mac integrity check](./exact/mac-release.md#todos-queue-integrity)
covers SQLite and the browser handoff. Before release, verify the builds on independent
GitHub runners with fresh authenticated installs, test the supported
mobile hosts and obtain release approval.

### Paired web and Mac verification

On 28 December 2026 two checkouts of `5930ca1` passed uncached
type checks and production builds of Todos and Notes. Both used Node
24.20.0 and pnpm 12.14.0. The second checkout used a frozen offline
install with scripts disabled. The private package's install step
normally downloads its CSS. For this rehearsal the second checkout
used the locally installed HeroUI Pro React 1.0.0-beta.11 files. All
538 package file hashes matched. This verifies reuse of one prepared
dependency on the same Mac. The independent [hosted comparison](./web-release.md#verified-hosted-comparison-on-28-december-2026)
later passed with fresh dependency installs.

The [web sampler](../../../vx/tools/release/pilot-sample.mjs) checked
app identities, manifests, workspace and installed lockfiles. Only
prerender timestamps differed. Both reports produced the same combined
digest, `0c1d2aacb222368df101fa00279047a09e58fad43ff5ead972ba93b65a84e93b`.

| Product | Files | Digest     | SHA-256                                                            |
| ------- | ----: | ---------- | ------------------------------------------------------------------ |
| Todos   |    50 | First raw  | `de6460be726d3c8839f7a8c2d7024f582ae54e5862fed18634418807ce7b1d59` |
| Todos   |    50 | Second raw | `c841da9169cf45307a5b79baaf2199cbd5d688e0bd143af26f575b598769ba76` |
| Todos   |    50 | Normalized | `05e7dee73be2427ba2133f85c85ea54aa119eff367fb2d73460832225c8b283f` |
| Notes   |    46 | First raw  | `1ea998bc5010c74526c6147d4844114acb4d3919d4e8a689fc8da3210cfd8151` |
| Notes   |    46 | Second raw | `1e17c86f0efbf4cfeba3e36a58b147f8afc79b86d9b0e3d9df13a81efd3e4cfd` |
| Notes   |    46 | Normalized | `77174a6e276bf0819ef8a9021126a35a291a73e49bb6f364d98679f73f4c34ae` |

The [Todos workspace rollback](./connected-todos.md#recover-a-signed-in-workspace)
and [Notes browser rollback](./notes.md#rehearse-notes-recovery)
used `4ee77cd` as the previous web build. The eight checks
passed. Todos kept a private queue through offline reload and account
switches, replayed its original operation once and sent no duplicate
after upgrading again. Notes kept the offline edit and pin through the
same sequence and left a future schema untouched. The ignored reports
are `first.json`, `second.json` and `restore.json` under
`dist/release/<full-commit>/web/` on the original Mac.

The [two optimized Todos builds](./exact/mac-release.md#repeatable-todos-rollback)
used this same frontend commit. Both passed SQLite rollback. Keep these
results separate from independent runner and standalone mobile evidence.

### Local web release rehearsal

On 19 December 2026 two separate archives of `9ce7d8b` on one Mac passed
uncached typechecks and builds with Node 24.20.0, pnpm 12.14.0 and a frozen
offline install. Use the project's approved install scripts so HeroUI Pro
can prepare its CSS. Both installs produced matching workspace and installed
dependency lockfiles. Only prerender timestamps differed in the public files.

| App   | Files | Digest     | SHA-256                                                            |
| ----- | ----: | ---------- | ------------------------------------------------------------------ |
| Notes |    46 | First raw  | `632cd21c94c195cdfcd87acd93bd6ef6015c91ad2b848bbfcacdab7265b76c20` |
| Notes |    46 | Second raw | `5515ffb9aad7226f7b192e765ad29b8839a63691b91aa2cfc7f3ac5a743ba18b` |
| Notes |    46 | Normalized | `acbea00519eb74ac13c7a8e1656752afa5ecd124f748eafaab273408b98eb439` |
| Todos |    50 | First raw  | `ea4e2452993a8b39ef6ddd8b896abf82aa85c31f15e23d934a0054057cbcd0a2` |
| Todos |    50 | Second raw | `c24ab1a381ef19d7796eac94ae07eabe275d075a2c7e1ac5be559a8c207dd758` |
| Todos |    50 | Normalized | `591e6ab8ad68b1f166bbabd4ce7222a69d6d00a8b71681add0dc45f4e55bfa16` |

The [web rollback rehearsal](./connected-todos.md#rehearse-a-web-rollback)
passed for both copies of Todos on IndexedDB v1. On 20 December 2026,
the connected Todos client at `ffe6dc8` also upgraded a v1 profile to v2.
The restore client at `edfbce6` recovered the unsent edit on v2 and
retried the lost response without duplicating the server change.

The [macOS recovery test](./connected-todos.md#rehearse-sqlite-recovery-on-macos)
verified the Todos SQLite migration at `71abffe` and the previous embedded
client on one development host. Four application payloads matched across
two clean output directories. [Notes recovery](./notes.md#rehearse-notes-recovery) also passed on 23 December
with two local browser payloads and two modules on the same Mac host.
[Recovery with disposable accounts](./connected-todos.md#recover-a-signed-in-workspace)
also passed in Chromium and on macOS. On 28 December 2026 the
[Exact 3 Todos checks](./exact/connected-todos.md#storage-checks-on-28-december-2026)
verified damaged-store handling and recovery in Chromium and both Mac build modes.
The [optimized sign-in and rollback run](./exact/mac-release.md#todos-sign-in-and-rollback)
at `bc72ee4` passed 163 steps in 29 launches on one Mac.
The [browser account rollback](./connected-todos.md#rehearse-a-browser-account-rollback)
at `d91a36d7` also passed with local cookies and the Go reference. Alice's
offline edit remained private when Bob used the older client. Retrying
under Alice produced one database receipt. The separate access check
blocked uploads after membership removal. Both clients used the same
IndexedDB schema.

On 29 December 2026 the [two-version Go and browser rehearsal](./connected-todos.md#rehearse-a-go-and-browser-rollback)
at `b76203e5` passed on one Mac with a synthetic issuer. Restarting Go
required a fresh sign-in. After key rotation and a lost response, the
upgraded client recovered the pending edit with one SQLite receipt.
Restore the browser before reverting the service. Keep the database,
account mappings and browser site data intact.

Independent native builds, signed
binary and mobile rollback, credential recovery with the real provider
and approval of performance budgets remain open.

## Optional hardware follow-up after launch

Record the model, OS, app version and reproduction steps with each beta or
public report. Keep hardware results separate from the simulator matrix.
If a report needs a private reproduction, use [Ad Hoc installation](./adhoc.md)
for a registered Apple device or the [stock Android guide](./android.md).
Collect a [remote switch report](./adhoc.md#check-a-remote-switch-report)
or use the [connected development client](./native-go.md#collect-switch-evidence-on-a-physical-apple-device).
For live edits, build a client with the [approved worker hostname](./native-go.md#private-https-on-a-prepared-worker).
Edit the Contract view and shared TypeScript count rule. Record reload behavior
and state retention separately from the bundled switch results.

## Release checks

- **Windows and Linux.** Apply the [PWA-first policy](./README.md#desktop-platform-policy).
  Include desktop browser checks in web QA. Track each approved native exception
  with its product, OS, owner, acceptance test and rollback path. Only those
  products add the corresponding native build and test jobs.
- **Every Native Go or CLI change.** Pair a simulator, switch projects, test revoked
  access and an incompatible host, then reconnect to the last supported client.
  Verify that compatible saves trigger zero native builds and that project data
  stays isolated.
- **Every client change.** Run affected Nx tests, type checks and lint. Build the
  web app and exercise browser interactions. Drive changed native workflows with
  the Contract suite on each affected host. A change to `@vx/<product>` affects both clients.
- **Every UI or SDK upgrade.** Compare screenshots and real interaction on iPhone,
  iPad, Duo, Mac and Android. Check compact and expanded layouts, large text,
  contrast, reduced motion, keyboard access and screen readers. Include the oldest
  supported OS and the current release. Test major SDK betas on the reference apps first.
- **Every service change.** Check OpenAPI compatibility, generated clients,
  authorization across workspaces, migrations and retries with previous clients.
- **Every rollout.** Record the tested revisions, device coverage, failures,
  exceptions, owner and rollback version. Review agent-produced code with the
  same tests and a maintainer who can diagnose failures.

For a major platform redesign, **target at least 90% of existing product screens
requiring no screen-specific source changes**. Count passing screens with unchanged
product UI source divided by all screens in the pre-upgrade inventory. Include
untested screens in the denominator. Track shared-package effort, regressions and
accessibility failures separately. This is a proposed target for future upgrades.
