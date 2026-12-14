# Vezham Native Go

[Native Go](../../../apps-internals/native-go) is the internal Apple preview client.
Its bundle ID is `app.vezham.native.go`. The client bundles two trusted projects for offline use.
The [local preview](#private-preview-proof) also applies compatible saves on macOS.
Physical devices and remote access need separate verification.

## One host, two previews

The [builder](../../../apps-internals/native-go/tools/build.mjs) links ExactKit
once. The [preview baker](../../../apps-internals/native-go/tools/previews.mjs)
compiles two distinct Contract plans and Hermes modules for the host identity.

- **Todos** uses the [product's original view and data module](../../../apps/todos-native)
  and `@vx/todos`. The standalone product keeps `app.vezham.todos`.
- **Inventory** uses the [client's reference Contract](../../../apps-internals/native-go/app.contract)
  and [TypeScript module](../../../apps-internals/native-go/app.ts). Ship or receive
  notebooks and check the reorder message.

The native selector owns navigation between projects. A switch discards transient
state, including unfinished edits. [PreviewHost](../../../apps-internals/native-go/host/Sources/NativeGo/PreviewHost.swift)
checks the plan and bytecode digests and host ID, disconnects the old session,
destroys it, asks Exact to accept the new generation and boots a fresh session.
Each preview has an empty asset namespace. Reject unexpected grants, native data
sources, backend origins and custom surfaces. Do not accept arbitrary project URLs
or untrusted code. This prototype has no account or persistent storage isolation
for third-party apps.

## Run on macOS

Use the pinned Exact checkout, Bun 1.4.2, Rust toolchain and Xcode 27.1 or later.
Only the build step compiles the client. Use the Nx targets from the repository root.

```sh
pnpm nx run native-go:check-native
pnpm nx run native-go:test-host
pnpm nx run native-go:build-mac
pnpm nx run native-go:test-mac
pnpm nx run native-go:mac
```

The switch test runs the original Todos suite, rejects an unknown selection,
drives Inventory to zero stock and returns to an empty Todos list. It reruns
the Todos suite from scratch, checks the process ID, session count and binary
digest, then writes `apps-internals/native-go/dist/macos/passed.json`.
The [central simulator build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49246309511)
from `f00c927` passed on an iPhone 18 Pro simulator with iOS 27.2. Both macOS
and iPhone Simulator completed 96 steps and 44 Contract assertions in one
process per platform. The runner checked that the executable stayed unchanged
and only one session remained active. Switching between bundled projects
requires no build or installation.

## Test an iPhone simulator on Mac 2

From a clean checkout of the published `timeline` revision, run
`pnpm nx run native-go:build-ios-ci`. The [simulator workflow](../../../.github/workflows/native-go.yml)
has read-only repository access and no distribution step. It packages the app,
two compiled suites and a portable test runner. Check the job's SHA-256 summary
before extracting the inner ZIP. The GitHub artifact expires after three days.

On an Apple silicon Mac with Node 24 and Xcode, download the successful run into
a fresh directory. Compare the inner ZIP digest with the workflow summary before
running any code. Select a dedicated iPhone simulator. Installation replaces
only `app.vezham.native.go` on the selected device. Leave the standalone Todos
app and other simulators alone.

```sh
gh run download "$RUN_ID" --repo vezham-labs/vx-fe-exact -D "$DEST"
cd "$DEST"
echo "$EXPECTED_SHA256  native-go.zip" | shasum -a 256 -c - || exit 1
ditto -x -k native-go.zip .
cat native-go/build.json
xcrun simctl list devices available
```

Verify the run, attempt, commit, bundle and simulator target in `build.json`.
Run `EXACT_SIM="$UDID" node native-go/verify.mjs` with the selected UDID.
Return `native-go/passed.json` and its checksum, or the first error. A Mac 2
check uses the downloaded binary. It needs no source checkout or build tools
beyond Xcode and Node. If sandbox access to CoreSimulator fails, use the
[manual terminal steps](./ios-builds.md#2-test-a-downloaded-app).

## Prepare a physical iPhone, then an iPad

The device path is implemented locally and awaits a private signing Mac and
hardware verification. Keep the last verified simulator kit. An iOS Simulator
executable cannot run on a physical Apple device.

1. After review and separate authorization to publish, run
   `pnpm nx run native-go:build-device-ci` from the clean published revision.
   The workflow compiles for `aarch64-apple-ios` and packages an ad hoc signed
   device executable. It has no installation rights on a stock device. The
   public build job uses no Apple credentials and uploads no profile.
2. On the private signing Mac, use the same checkout and download the matching
   artifact. Extract the outer artifact only. Set `VX_DEVICE_ZIP` to the inner
   `native-go.zip`, `VX_DEVICE_SHA256` to the trusted job summary digest and
   `VX_DEVICE_COMMIT` to the full reviewed revision. Supply `EXACT_IDENTITY`
   as the SHA-1 of an installed Apple Development identity, `EXACT_PROFILE`
   as the absolute path to the explicit development profile for
   `app.vezham.native.go`, `VX_DEVICE_UDID` as the selected registered device
   and `VX_SIGNED_OUTPUT` as a new absolute directory outside the checkout.
   Keep all signing inputs and the resulting app private.
3. Run `pnpm nx run native-go:sign-device`. The signer checks the build,
   certificate, team, expiration, entitlement and device membership before
   signing. It never installs or uploads the result. See Apple's
   [provisioning profiles](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles).
4. On the connected-device Mac, confirm the physical iPhone, trust the Mac
   and enable [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)
   if prompted. Transfer the signed app privately if necessary. Confirm its
   signature before installing. This replaces only Native Go on the selected
   device. Leave any existing Todos app installed.

```sh
xcrun devicectl list devices
codesign --verify --strict --deep "$VX_SIGNED_OUTPUT/NativeGo.app"
xcrun devicectl device install app --device "$VX_DEVICE_UDID" "$VX_SIGNED_OUTPUT/NativeGo.app"
xcrun devicectl device process launch --device "$VX_DEVICE_UDID" app.vezham.native.go
```

Start with the offline previews. Add a distinctive task, complete and reopen
it, delete it and check the remaining count. Leave another task in Todos.
Switch to Inventory. Verify three units, ship one, check the reorder message,
and receive one. Return to Todos and check that it is empty. Record the commit,
device model, OS, process IDs before and after switching and the signed binary
digest. Do not record device identifiers in the handbook. Repeat separately
on the registered iPad after the iPhone passes. This manual check does not
establish live network access or replace the automated simulator report.

## Next milestones

The next physical-device build needs Apple development signing and a
[registered iPhone](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices).
Keep development signing and device profiles off the public artifact path.
Test the iPhone before the iPad. Reserve [TestFlight](./ios-builds.md#3-configure-internal-testflight)
for product betas.

[Exact's development loader](https://exact.expo.dev/docs/reference/developer/open-the-same-development-url-on-apple-hosts)
checks the native build receipt for the host and target. Remote previews must
preserve these checks and reject unsupported capabilities. A QR code alone
cannot make a standalone Todos binary load another project.

Keep the client, runtime checks and server independently testable. If extracted,
the proposed package names are `@vezham/dev-client` for development features
in a dedicated app, `@vezham/dev-runtime` for session and compatibility logic
and `@vezham/dev-server` for remote previews. Keep these separate from
`@vezham/native-go`, the package used by the internal client.

## Private preview proof

The Vx Native CLI prototype lives in [the workspace](../../../apps-internals/native-go/tools/dev.mjs).
By default each uncached Nx target starts a separate worker bound to `127.0.0.1` on this
Mac. The worker compiles one project's Contract and TypeScript using the pinned
Exact compiler. It does not build a mobile client. Use trusted local sources.
The worker and the terminal run under the same operating system account.

1. Run `pnpm nx run native-go:build-mac` once after a host change.
2. Run `pnpm nx run todos-native:dev` in one terminal. For the embedded
   Inventory example use `pnpm nx run native-go:dev` in another.
3. Open the app with `pnpm nx run native-go:mac`. Select the project, choose
   **Pair** and paste the private code using the command printed by its worker.
   Keep the code out of chat, source control, screenshots and shared clipboards.
   The QR image contains an invitation without the private code. The app asks
   for the code even if opened from the invitation.
4. Edit the count text in `apps/todos-native/app.contract` or the count rule
   in `packages/vx/products/todos/src/index.ts`. The revision advances after
   Exact accepts a replacement. A syntax error preserves the last working UI.
   A short interruption retries the connection. Select **Disconnect** to return
   to bundled content. Stop the worker with Control-C.

Pairing protocol 2 requires a matching client build. The invitation expires
after two minutes. On its first use the worker deletes the private code file
and replaces the invitation secret with a fresh session key. The original
code can no longer read or close that session. If the client does not confirm
within 15 seconds, the worker issues a new invitation. Confirmed sessions expire
after one hour. Compiler and QR helpers receive only toolchain settings.
The client checks the project, revision, response signature, plan and bytecode.
The worker checks the shipped SDK revision, target and compatibility ID. Switching
cancels the poll, closes the old session and starts with fresh state. Each
worker holds one project's current preview in memory. Re-pair to return.

`pnpm nx run native-go:test-live` uses disposable source copies. It drives the
real Mac app through a text edit, an invalid edit, recovery, a dropped connection,
a shared TypeScript edit, a project switch during a pending request and access
revocation. Its report is `apps-internals/native-go/dist/macos/live-passed.json`.
The two reference apps have no user accounts or persistent product credentials.

## Private HTTPS on a prepared worker

Loopback on a physical phone points to the phone itself. The default device
build runs the two offline examples. A live device session requires a trusted
private network and a device build configured for that worker.

1. Choose a stable DNS name for a trusted worker. Set `VX_PREVIEW_HTTPS_HOST`
   on the builder before creating the client. Supply only the hostname.
   The GitHub workflow can read this as a repository variable. Any name in a
   public artifact is visible to readers. Use a private builder for internal
   hostnames. The signed app fixes the hostname and refuses redirects.
2. Copy the matching `NativeGo.app/PreviewClient.json` from the verified
   artifact to the worker. Set `VX_PREVIEW_CLIENT` to its absolute path. The
   worker must use the same Exact revision and the selected project's sources.
3. On the worker set `VX_PREVIEW_ADDRESS` to one private IPv4 interface,
   `VX_PREVIEW_TLS_CERT` to the PEM chain trusted by the test device and
   `VX_PREVIEW_TLS_KEY` to its owner-only private key file. Keep these files
   outside the checkout. Use separate credentials for app signing.
4. Run the project's Nx dev target. The worker checks the TLS identity and
   listens on a dynamically allocated port on the selected interface. Keep
   it reachable only by the intended devices. Open the invitation with the
   system camera, confirm the workspace and enter the separate private code.
   Disconnect to revoke the session.

`native-go:test-host` exercises HTTPS with a disposable certificate on loopback,
including a mismatched hostname. It makes no system trust changes. The physical
connection is unverified. Each worker still requires a trusted developer's
checkout. Multi-user hosting needs account authorization, private source sync,
isolated workspaces and independent access reviews before onboarding other teams.

## Remote Nx preview target

**Proposed.** Vx Native CLI will add a `dev` target to each native Nx project.
Run `pnpm nx run <product>-native:dev` at the workspace root. Each target
starts or reconnects to its own remote workspace and prints a pairing QR code.
For example, a team with Todos and CRM would run these in separate terminals.

```sh
pnpm nx run todos-native:dev
pnpm nx run crm-native:dev
```

CRM is illustrative. The [Todos commands](./README.md#project-layout-and-nx-commands)
include `pnpm nx run todos:dev` for the website. The native target currently serves
only the private local preview.

Register the target through `@vx-cli/native` and reuse `@vx-cli/dev` for
pairing, reconnection and logs. Read the project root from Nx so a folder
move does not break the session. Keep the live target uncached. Stopping the
target closes the connection and invalidates outstanding pairing codes.
Keep compilation and signing on the [central workers](./mobile-builds.md).

## From a saved edit to a device

1. **Select.** Nx selects the native project. The target resolves the developer,
   manifest, shared sources and SDK requirements. Send the selected revision
   and incremental edits to a private remote workspace. For Todos, include
   changes to `@vx/todos`. Exclude secrets, build outputs and unrelated apps.
2. **Pair.** The server returns a short-lived, single-use pairing code. Scan it
   in Native Go, sign in, check the project and environment, and confirm. Validate
   project access on the server. Treat the QR code and deep link as invitations.
   Keep credentials and signing keys out of both. See the
   [device authorization guidance](https://www.rfc-editor.org/rfc/rfc8628.html#section-3.3.1).
3. **Check compatibility.** Match the installed client's platform, runtime version,
   Exact revision, build receipt and supported capabilities to the requested
   preview. Reject an unknown or incompatible build and show the missing capability
   and a link to the appropriate internal build. Never load arbitrary URLs.
4. **Preview.** The remote worker compiles Contract, bundles supported TypeScript
   and serves the plan and assets over authenticated HTTPS. Apply compatible
   saves in place. Keep the last working preview on a compile error and show the
   error in DevTools. A reconnect fetches the latest compatible revision.
5. **Switch.** End the previous session, cancel requests and subscriptions, and
   dispose of its runtime before opening the next project. Scope tokens, files,
   caches and logs to project, environment and user. Recheck access when opening
   recent projects. Sign-out clears local credentials and revokes active sessions.

Exercise push notifications, universal links, app groups, payments and other
identity-bound behavior in the product's own signed build. A shared preview
cannot verify those integrations.
