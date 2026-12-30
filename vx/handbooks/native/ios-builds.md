# Build Todos and Notes centrally for iOS Simulator

**Exact 2 reference.** For Exact 3, use the [iOS lab instructions](./exact/native-go-ios.md).

[Native overview](./README.md) · [Rollout](./rollout.md) · [Workflow](../../../.github/workflows/native-ios.yml)

The primary Mac dispatches a simulator build, GitHub Actions compiles it
and the second Mac runs the downloaded app. Use [Native Go](./native-go.md)
for shared previews. Notes is simulator-only. The optional TestFlight
path below is restricted to Todos. Deferring it lets the simulator artifact expire. Build and verify
the release revision again before promoting it.

A local ZIP can rehearse the second Mac steps before the workflow reaches
GitHub. Only a current GitHub build can be submitted for TestFlight. The
simulator ZIP contains a development app and source paths in the Exact receipt.
Keep local packages private. Artifacts and logs in a public repository are
accessible to readers. Never include customer data, credentials or private
resources in that build.

## Earlier simulator runs

[Run 49179660815](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49179660815)
built `app.vezham.todos` at `9ccb82d`. On 14 December 2026 the second Mac
reported all 40 steps and 19 assertions passing on an arm64 iPhone 18 Pro
simulator with iOS 27.2. The report matched the app receipt and compiled suite.
This evidence covers standalone Todos only.

The local rehearsal below and [GitHub run 49169692652](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49169692652)
used the previous bundle ID. Keep both reports for reference. TestFlight
requires a fresh Mac 2 pass for `app.vezham.todos` at the published commit.

On 13 December 2026 at 23:42:28 IST, the second Mac reported a pass on
iPhone 18 Pro, iOS 27.2 Simulator, arm64. The portable runner completed
all 40 steps and 19 assertions in the [Todos suite](../../../apps/todos-native/app.test.contract).
The result matched the ZIP metadata, the development app's build receipt
and a fresh compilation of the suite. This run covered only the iPhone
simulator. The iPad and Duo simulators were untouched.

| Evidence              | Value                                                              |
| --------------------- | ------------------------------------------------------------------ |
| Project               | `todos-native`                                                     |
| App revision          | `1ae90116f1c9771ac599a40450db08407a13882a`                         |
| Exact revision        | `539a36b928b688ac3ec1ad776ac3521ba900d3c0`                         |
| Toolchain             | Xcode 27.2, Swift 6.4.2, Rust 1.100.1                              |
| Simulator ZIP SHA-256 | `026d4c71da6ef44d69a5dd8cce925fa67ab64f03c118166191dcf513a40eacb9` |
| `passed.json` SHA-256 | `34eba78bfd616ba8f40e47edacbf31f3141806c2f329852c9f1bee3a847b5de6` |

## Rehearse both suites on macOS

Use an Apple silicon Mac, Node 24 and existing trusted development hosts
with the standalone bundle IDs. Point the tools at the [pinned checkout](../../tools/native/ios-projects.json)
and its matching binaries. Neither a simulator nor a mobile build is required.

```sh
export EXACT="/path/to/exact"
export VX_CONTRACT_BIN="/path/to/target/debug/contract"
export VX_PROOF_BAKER="/path/to/target/host-dev/exact-js-bake"
export TODOS_MAC_APP="/path/to/Vezham Todos.app"
export NOTES_MAC_APP="/path/to/Vezham Notes.app"
pnpm nx run-many -p notes-native,todos-native -t exact2-test-portable-mac --parallel=1 --skipNxCache
```

The [Mac runner](../../tools/native/portable-mac.mjs) checks each signed
host, stages the current product payload and drives the same Contract steps
as the iOS kit. Each run starts with an isolated store. For Notes the first
process closes after restoring a deleted note. A second process reads the
same SQLite store and checks the note count, edited body and pinned note.

| Product | Steps | Assertions | Launches | Mac payload SHA-256 prefix |
| ------- | ----: | ---------: | -------: | -------------------------- |
| Todos   |    68 |         30 |        1 | `5f50a3e263c6`             |
| Notes   |    66 |         23 |        2 | `d5db812afa6d`             |

On 23 December 2026 both suites passed twice with identical payloads per
product at `d44105f`. These are local Mac measurements. Check each simulator
separately with a matching GitHub Actions kit.

## 1. Request a simulator build

The [workflow](../../../.github/workflows/native-ios.yml) must already be on
the default branch, `timeline`. Use a clean checkout at the published commit
and authenticate GitHub CLI with workflow access. Nothing pushes from Nx.

```sh
pnpm nx run todos-native:test-ios-tools
pnpm nx run todos-native:exact2-check-native
pnpm nx run todos-native:exact2-build-ios-ci
gh run list --workflow native-ios.yml --limit 5
```

For standalone Notes use `pnpm nx run notes-native:test-ios-tools` and
`pnpm nx run notes-native:exact2-build-ios-ci`. The equivalent manual run selects
**Exact 2 rollback · Native iOS**, branch **timeline**, the exact published commit and either
**todos-native** or **notes-native**. Leave `simulator_result` empty. A caller may also
use `workflow_call` from a manually dispatched workflow on the same branch.
Use the same caller for the simulator and TestFlight requests.

The runner checks the launcher against [approved Exact revisions](../../tools/native/ios-projects.json).
It selects Xcode 27.1 on the [xcode-27 image](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md),
installs the pinned Rust target and Hermes, and checks Exact's prerequisites.
The workspace uses pnpm and Nx. The native worker uses Bun 1.4.2 for Exact
without installing the web workspace. It builds the simulator app with
`ios --no-install` and compiles the [Todos](../../../apps/todos-native/app.test.contract)
or [Notes](../../../apps/notes-native/app.test.contract) suite. For Notes,
the worker links the workspace copy of `@vx/native` before compiling.
These steps alone do not establish a simulator pass.

Inspect disk usage in the job. Exact estimates 20 GB for a cold build.
If storage is insufficient, set the repository variable `VX_IOS_RUNNER`
to a trusted, disposable Apple silicon worker with more storage and the
same Xcode path. Keep the developer Macs out of the signing pool.

## 2. Test a downloaded app

On Mac 2 use Node 24, full Xcode and an existing iOS 17 or newer simulator.
Use a dedicated target, starting with iPhone. Installation replaces the
selected product (`app.vezham.todos` or `app.vezham.notes`) on that simulator.
An older build with a different ID can coexist under the same display name.
Run one device at a time.
No workspace clone, Rust, Bun, pnpm, provisioning profile or additional
runtime is required here.

Download the simulator artifact from the successful GitHub run. Extract the
outer GitHub ZIP first, or use `gh run download "$RUN_ID" -D "$DEST"` with a
fresh destination. The kit expires after three days. In the folder containing
`todos-native.zip`, compare its SHA-256 with the trusted workflow summary
before running code from the archive.

```sh
shasum -a 256 -c todos-native.zip.sha256
kit=$(mktemp -d)
ditto -x -k todos-native.zip "$kit"
xcrun simctl list devices available
```

Confirm that `todos-native/build.json` in the extracted kit matches the
GitHub run, attempt, commit and bundle ID `app.vezham.todos`. Select the
dedicated iPhone's UDID from the list and run

```sh
EXACT_SIM="$UDID" node "$kit/todos-native/simulator.mjs"
cat "$kit/todos-native/passed.json"
```

When Mac 2 already has the matching source revision and Nx installed,
`VX_IOS_KIT="$kit/todos-native" EXACT_SIM="$UDID" pnpm nx run todos-native:exact2-test-ios-artifact`
also checks the project, commit, Exact pin and bundle ID. The existing
`test-ios` target remains the full Exact driver and can compile locally.

For Notes substitute `notes-native` for `todos-native` in the ZIP, checksum,
kit and Nx commands above. Verify `app.vezham.notes` and set `EXACT_SIM`
explicitly. Repeat on dedicated iPad and Duo simulators. Use a fresh kit
directory for each target or copy the report out before the next test.

The [portable runner](../../tools/native/simulator.mjs) checks the app
signature, architecture and platform, boots the selected simulator and
uses Exact's development socket. It handles one test with text, tree and
state assertions, data waits, text replacement, Enter, presses and plain
reloads. It checks the socket process ID after each launch. Compare
`passed.json` with the [suite counts](#rehearse-both-suites-on-macos)
for the reviewed revision. Notes requires two different process IDs.
Unsupported operations fail. Treat a missing report or failed command as
unverified. Preserve the report with the kit digest, run and target.

If a sandbox reports that CoreSimulatorService refused the connection,
first check **Device Hub** in Xcode and have the operator run the read-only
device listing in their Mac terminal. Respect denied escalations. A service
error alone does not establish that a runtime is missing. If the listing
also fails in the terminal, record the first error and `xcode-select -p`
before changing the machine.

### Codex prompt for the second Mac

> Test the existing Vezham Todos simulator ZIP in Downloads. Compare its
> SHA-256 with the expected digest I supplied from the trusted build. Stop on
> mismatch. Extract into a fresh temporary directory with ditto. Do not install
> dependencies, compile, download runtimes, change permissions or upload.
> Use an available dedicated iPhone simulator. If simctl is blocked and
> escalation is disabled, give me a read-only command to list devices in my
> own Rex terminal. Wait for my output and confirmation of which simulator
> can have `app.vezham.todos` replaced. Then give me the exact Rex command
> with the confirmed UDID and absolute path to the extracted simulator.mjs.
> Keep the directory available. Read passed.json after I run it and report
> the device, runtime, revision, steps and assertions or the first failure.

## 3. Configure internal TestFlight

Create the App Store Connect record and check that the team can provision
the [manifest](../../../apps/todos-native/app.json) ID `app.vezham.todos`.
Use a matching [App Store distribution profile](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/).
Confirm the provisional [app icon](../../../apps/todos-native/assets/todos.png)
before the first upload. Register internal testers and enable automatic
distribution for the internal group if desired.

Create the [GitHub environment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
`ios-testflight-todos-native`. Restrict deployments to `timeline`, require a
reviewer, and keep the following credentials in that environment only.
The `ios-simulator` environment needs no Apple credentials.

| Setting                                                       | Value                                                                                               |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Variable `APPLE_BUNDLE_ID`                                    | `app.vezham.todos` for Todos                                                                        |
| Variable `IOS_VERSION`                                        | Marketing version for the next upload                                                               |
| Variable `IOS_TESTFLIGHT_ENABLED`                             | Set to `true` after configuring review and signing                                                  |
| Secrets `IOS_P12_BASE64` and `IOS_P12_PASSWORD`               | Base64 of one Apple Distribution certificate with private key, and its export password              |
| Secret `IOS_PROFILE_BASE64`                                   | Base64 of the matching distribution profile                                                         |
| Secrets `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8_BASE64` | App Store Connect team key ID, issuer UUID and base64 of the private key file authorized for upload |

Transfer the verified `passed.json` to the primary Mac. Review it against the
second Mac's output. The report is unsigned and requires human review. Keep
the result outside the checkout. The workflow validates its project, commit,
Exact pin, bundle, iPhone runtime, GitHub run, attempt and artifact name with
the fingerprint of the compiled suite and app receipt. A different revision,
expired artifact or rerun requires another simulator check.

```sh
VX_IOS_RESULT="$HOME/Downloads/passed.json" pnpm nx run todos-native:exact2-distribute-ios
```

Approve the deployment only after checking the result. The job creates an
ephemeral keychain and a fresh device archive, validates it and submits it
to [App Store Connect](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/).
The build number is `run_number.run_attempt`. Check it against prior uploads
when changing workflows. After processing and export compliance, install
from [TestFlight](https://developer.apple.com/testflight/) and repeat the
Todo interactions on the physical iPhone. Record that result separately.
Live reload and automatic device drives need a dedicated development build.

## Add another product

Register the project with its `bundle` and approved `exact` commit in
[ios-projects.json](../../tools/native/ios-projects.json). Reuse the
[uncached Notes targets](../../../apps/notes-native/package.json) and supply a
matching manifest, icon and single named Contract suite. Test new operations
in the portable runner before relying on them. Simulator registration grants
no signing or upload access.
