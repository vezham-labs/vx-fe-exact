# Vezham Native rollout

[Architecture](./README.md) · [Exact integration](./exact/README.md) ·
[Native Go](./native-go.md) · [Central builds](./mobile-builds.md) ·
[Release checks](#release-checks)

## Implementation phases

Phase 0 has a verified baseline. The Phase 2 bundled switch passed on macOS
and [iPhone Simulator](./native-go.md#run-on-macos). Physical devices and
Android still need verification. The platform team owns the client, CLI and
workers. Product teams own their tests and release decisions. The service and
design system work can proceed once the reference tests are stable.

### 0. Preserve the Todo reference — verified on web and Apple

Keep [the current example](./exact/README.md#how-todos-works-today) runnable without a backend.
Save the Exact commit, toolchain versions, device list and test results with each
reference build. Reuse the same add, trim, reject blank, complete, reopen, delete
and remaining-count scenarios across implementations. Recheck the baseline after
changes to the [native project configuration](./exact/README.md#native-project-configuration).

### 1. Centralize builds and verify physical devices

The [centralized Todos build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49179660815)
passed on the second Mac with `app.vezham.todos`. Defer TestFlight until a
product beta needs it. Test [Ad Hoc installation](./adhoc.md) on the registered
remote iPhone first and the iPad next. Record each manual result separately.
Collect [automated switch evidence](./native-go.md#collect-switch-evidence-on-a-physical-apple-device)
with a connected development client. Use a development build to edit the Contract
view and shared TypeScript count rule. Record reload behavior and state retention.
Use the [stock Android worker and artifact targets](./android.md) alongside the
[Apple targets](../../../apps/todos-native/package.json). Run the same Todo
test with stock Exact on an Android emulator and a physical Android phone.

Check the actual Exact revision resolved by the
[launcher](../../../apps/todos-native/exact.mjs) against the approved commit.
Fail CI on a mismatch. Track patches separately and upstream generic fixes.

**Exit when** clean workers reproduce the web and Apple baseline, the physical
devices pass the Todo scenarios, and both kinds of edit reach each device.
Record startup, frame times, memory, artifact size and build times. Agree on
acceptable regressions before evaluating Compose.

### 2. Prove that one Native Go installation can switch projects

Start with the [bundled Todos and Inventory previews](./native-go.md#one-host-two-previews).
Verify a fresh session in the same process on macOS and iPhone Simulator.
Repeat on physical iPhone, iPad and stock Android. Reject unsupported capabilities
before loading a preview. Keep product-specific signing tests separate.

**Exit when** switching Todos → second app → Todos changes neither the installed
binary digest nor the native build count on each platform. Verify that a
distinctive test task, credentials and pending requests never appear in the
other project. Refuse the incompatible preview with a clear next step. If
reuse fails, retain central per-product builds and document the Exact constraint
before investing in a shared client for that platform.

### 3. Connect Vx Native CLI to remote previews

The [local proof](./native-go.md#private-preview-proof) covers two independent Nx
workers, incremental source sync, single-use pairing, live edits, failure
recovery, worker replacement and a project switch during an active request.
The remote transport
and the physical devices still need an end-to-end run.

Register [the native Nx target](./native-go.md#remote-nx-preview-target) in
`@vx-cli/native`. Implement manifest validation, capability checks, remote
build requests and status reporting. Share session code with `@vx-cli/dev`.
Verify sync, reconnection and QR pairing on the private worker. Add recent
projects and per-session logs.
Keep React and macOS commands usable independently of the preview service.

**Exit when** `pnpm nx run todos-native:dev` and the second project's `dev`
target launch independent previews without a local mobile build. Edit a Contract
screen and shared TypeScript, then recover from network loss and a compile error.
Confirm expired and reused codes fail, revoked access closes a session and
simultaneous developers receive only their own edits.
Verify a required native rebuild runs centrally and leaves web and Mac work usable.

### 4. Extract the shared UI and token packages

The design system team extracts patterns that appear in Todos and the pilot
product. Start with a form row, primary action, empty state and count. Keep the
Todo title, count wording and reducer in the product. Add a catalog showing light
and dark mode, large text, loading, errors, disabled controls and keyboard focus.
Migrate the web OSS aliases independently of native renderer changes.

**Exit when** both clients retain the existing behavior, package exports work in
a clean consumer, and visual and accessibility checks confirm native controls
survive composition. Rehearse switching the web aliases back as a pair.

### 5. Add a connected Todo variant

The service and product teams implement [the client and service contract](./README.md#client-and-service-contracts).
Keep the local example for fast tests. Add a connected variant that exercises
workspace membership, durable IDs, offline changes, deletion and conflict handling.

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

Choose a real workflow such as customer management with sign-in, role-based
actions, search, filtering, a paginated grid, detail forms and attachments.
Exercise deep links, offline recovery, window resizing, Duo folding and keyboard
shortcuts. Add charts, notifications or payments when the product actually uses them.
Run the platform checks with a release build on representative hardware.

Once the second team has validated the layout, implement the proposed
[`@vx-cli/native:app` generator](../cli-template-baseline.md#products-with-a-react-site-and-an-exact-app).
Delegate to `exact new` at `apps/<product>-native`, connect the product package
and generate the native manifest and opt-in Nx targets. Test the shared preview and a dedicated signed build.

**Exit when** another team can generate, test and release a clean project without
copying Todo fixtures, maintaining a renderer or duplicating business rules.
Rerun the generator and verify that product-owned files and identities survive.
Check that each release artifact excludes Native Go and development credentials.

### 8. Roll out to 50+ products in cohorts

Publish a compatibility matrix for Native Go, Vezham Native SDK, Exact,
the CLI, renderer, UI packages and Apple and Android toolchains. Inventory
each product's owner, app IDs, native capabilities, required runtime, preview
method, last verified build and rollback version. Start with Todos and the pilot,
then onboard groups with similar capabilities. Leave specialized products on
dedicated central builds where needed. Use the [release handbook](../release.md)
for `canary`, `beta` and `stable` channels.

**Expand when** the current group meets the agreed preview and build budgets,
passes its release checks and has rehearsed rollback. On regression, pause
promotion, restore the last compatible package and renderer set, and verify it
against the current service. Keep previous API versions usable while installed
clients migrate.

## Release checks

- **Windows and Linux.** Apply the [PWA-first policy](./README.md#desktop-platform-policy).
  Include desktop browser checks in web QA. Track each approved native exception
  with its product, OS, owner, acceptance test and rollback path. Only those
  products add the corresponding native build and test jobs.
- **Every Native Go or CLI change.** Pair a device, switch projects, test revoked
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
