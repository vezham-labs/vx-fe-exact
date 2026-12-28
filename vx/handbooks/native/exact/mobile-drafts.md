# Check unsaved drafts on the Exact 3 simulator builds

The [standalone simulator kits](./mobile-lab.md) exercise Notes and connected Todos.
The apps run as separate processes. Todos uses the Go fixture with disposable
workspace accounts. This check does not cover production sign-in or Native Go.

## Results on 29 December 2026

The lab Mac ran one simulator at a time. Each client started three times with
a private SQLite copy. The test entered `Vezham draft` in a new note title or
the new task field, read back the exact text and checked Save or Add. It closed
the process without saving and compared the database with the original.
All 24 trials passed. The hashes of the installed apps matched the original
GitHub Actions kits.

| Apple target                     | App   | XCTest median |      Range | Max observed RSS |
| -------------------------------- | ----- | ------------: | ---------: | ---------------: |
| iPhone 17 Pro, iOS 26.3          | Notes |        410 ms | 400–410 ms |        288.0 MiB |
| iPhone 17 Pro, iOS 26.3          | Todos |        410 ms |     410 ms |        300.7 MiB |
| iPad Pro 11-inch M5, iPadOS 26.3 | Notes |        400 ms |     400 ms |        277.2 MiB |
| iPad Pro 11-inch M5, iPadOS 26.3 | Todos |        410 ms | 400–410 ms |        297.4 MiB |
| iPhone Duo, iOS 27.3             | Notes |        610 ms | 500–720 ms |        340.3 MiB |
| iPhone Duo, iOS 27.3             | Todos |        530 ms | 500–560 ms |        348.8 MiB |

Apple used [Notes build 52317854284](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52317854284)
and [Todos build 52320920419](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52320920419).
The interval begins at XCTest event synthesis and ends at the next query
after its app-idle wait. It includes synthetic typing and excludes the later
action poll. The log has 10 ms resolution. RSS was sampled about every
160 ms while the UI test ran. The 1,782 samples cover the app process.

Notes opened in split view on the 834-point iPad. Both compact displays kept
one pane. On folded Duo, Exact reported a 382 × 644 content viewport inside a
466 × 678 window. The verifier checks the first against the recovery launch
and the second against the closed position of the previous fold test.

| Android 16, API 36                                                                             | ADB median | Readback median | Frames | Frame p95 | Max observed RSS |
| ---------------------------------------------------------------------------------------------- | ---------: | --------------: | -----: | --------: | ---------------: |
| [Notes build 52320417991](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52320417991) |     727 ms |        3,553 ms |     55 |   66.7 ms |        139.8 MiB |
| [Todos build 52322258542](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52322258542) |     777 ms |        3,688 ms |     60 |   82.5 ms |        123.4 MiB |

The emulator check also confirmed that the action was disabled before typing.
ADB timing measures the input command. Readback includes the command, ownership
checks and UI Automator waiting for the accessibility hierarchy. Frame duration
runs from intended vsync to completion in the app’s `gfxinfo` samples. The test
resets frame statistics before typing and excludes flagged and incomplete frames.
RSS was sampled on launch, focus and readback. The first Todos attempt failed
at workspace selection because ADB preserved the HTTP Host header while the
test broker used a random port. The successful run used the recovery fixture’s
port 48786 at both ends. No app code or APK changed.

Treat these as automation diagnostics. The timing boundaries differ by host.
A sampled maximum can miss a transient memory peak. Before accepting a release
budget, trace individual inputs to presentation, profile large lists and measure
peak memory on the intended release build. Review Duo’s variability on an idle
host. Keep [launch measurements](./measure-ios-start.md), recovery and fold
runs separate.

## Separate iPhone replay

The portable collector passed another three Notes launches and three Todos
launches on the same iPhone 17 Pro simulator. The XCTest medians were
400 ms and 410 ms respectively. The maximum observed RSS was 286.1 MiB
for Notes and 301.2 MiB for Todos. The first table excludes these six
launches. All 131 release tests passed, including checks for missing
observations, wrong process identity and an unexpected window size.

## Repeat on a dedicated lab target

Follow the [kit checks](./mobile-lab.md#verify-the-download) first. Keep the
kit in an unmodified directory and set `VX_KIT_DIR`, `VX_KIT_NAME` and
`VX_KIT_RECEIPT_SHA256` from the reviewed Actions output. Use private test
files and a fresh output path. No production identities or customer data.

- **Notes** uses `VX_NOTES_SEED` and `VX_NOTES_SEED_SHA256` for a closed
  one-note test database. Use the same input for all trials.
- **Todos** uses `TODO_API_BIN` and `VX_TODO_API_SHA256` for the reviewed
  Go fixture. The app enters the Alice / North workspace. The broker listens
  only on loopback. Leave conflicting services running and retry when idle.

For Apple, boot only the dedicated simulator. Set `EXACT_SIM`, `VX_LAB_FAMILY`
(`iphone`, `ipad` or `duo`) and `VX_IOS_DRAFT_REPORT`. Use the closed position
for Duo. Supply a trusted prebuilt [XCTest observer](../../../../vx/tools/native/ios-draft/Observe.swift)
as a separate test product. Set `VX_XCTEST_PRODUCTS` to its Products directory,
`VX_XCTEST_PRODUCTS_SHA256` to the reviewed manifest digest and
`VX_OBSERVER_SHA256` to the SHA-256 of the Observe test plug-in executable.
Check both values on the trusted builder before transfer.

For a new observer build, run the following on a trusted Apple build worker.
Keep the resulting test bundle separate from both app kits. The dedicated
observer source passed parsing and formatting here. The simulator runs
used the previously built observer with the same two test methods.

```sh
xcodebuild build-for-testing -scheme Observe \
  -project vx/tools/native/ios-draft/Observe.xcodeproj \
  -destination 'generic/platform=iOS Simulator' -configuration Release \
  -derivedDataPath "$RUNNER_TEMP/observer" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES
export VX_XCTEST_PRODUCTS="$RUNNER_TEMP/observer/Build/Products"
node vx/tools/release/ios-draft-lab.mjs --digest
shasum -a 256 "$VX_XCTEST_PRODUCTS/Release-iphonesimulator/Observe-Runner.app/PlugIns/Observe.xctest/Observe"
```

The lab runs `pnpm nx run @vx:measure:ios-draft`, which calls
`xcodebuild test-without-building`. It checks the test products, app signature,
process and simulator. It refuses an unrelated observer installation.
The December run used the lab’s existing fold observer. A freshly built observer
needs its own reviewed digests.

For Android use an empty, disposable arm64 API 36 emulator with the app
and matching fixture APKs installed. Set `VX_ANDROID_SERIAL` and
`VX_ANDROID_DRAFT_REPORT`. Run `pnpm nx run @vx:measure:android-draft`.
Close this instance after the app check and confirm ADB has dropped the
serial before starting the next instance. The probe checks the foreground
app and PID, stages the fixture and removes its own port mapping.

On a lab without workspace dependencies, run the corresponding Node script
from the same reviewed source subset. The Android command uses
`node vx/tools/release/android-draft.mjs` and the Apple command uses
`node vx/tools/release/ios-draft-lab.mjs`. The lab does not compile the apps.

## Verify reports on the development Mac

Transfer only the JSON over the private link. Set `VX_LAB_REPORTS` to the
matched recovery directory. Keep the same kit, report path, family and
observer or seed digest as appropriate. Set `VX_IOS_SQLITE_VERSION` or
`VX_ANDROID_SQLITE_VERSION` to the lab’s `node -p process.versions.sqlite`
for Todos. The December lab used SQLite 3.51.2.

```sh
pnpm nx run @vx:verify:ios-draft
pnpm nx run @vx:verify:android-draft
```

Run the command for the current report. Review the timestamps, sample counts,
test-product hashes and simulator identity with the report. The verifier
checks consistency with the kit and the separate recovery run. Only accept
reports from a trusted lab.
