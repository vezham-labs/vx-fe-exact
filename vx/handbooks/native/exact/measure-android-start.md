# Measure Exact 3 startup on Android

Use the [verified GitHub Actions kits](./mobile-lab.md#android-emulator-recovery-after-both-fixes)
and a fresh, disposable arm64 emulator for each product.
The [startup command](../../../tools/release/android-start.mjs) requires
the matching test companion. It checks the package bytes and refuses an
existing database or a running pilot.

## Results on 28 December 2026

The dedicated mini ran the [Notes kit](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52320417991)
and [Todos kit](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52322258542)
from `ef1d3153` one at a time on Android 16, API 36. The verifier at
`cb38a2e9` checked both timing reports against the same artifacts,
emulator identity and [SQLite recovery evidence](./mobile-lab.md#hosted-recovery-totals).
All 12 measured launches were cold starts. The two temporary emulator
instances closed after their respective runs.

| App   | First (ms) | Later median (ms) | Later range (ms) | Largest RSS sample (MiB) |
| ----- | ---------: | ----------------: | ---------------: | -----------------------: |
| Notes |      1,361 |             1,499 |        751–1,882 |                    128.5 |
| Todos |      1,934 |             1,384 |      1,165–1,514 |                    131.8 |

Android's Activity Manager reports `TotalTime` from `am start -W`.
The probe requires a successful cold launch of the selected activity
and a new process ID each time. It waits 20 seconds after the first
process closes, then records five more launches. Each process must
show the expected labels in the app's own UI hierarchy. After that
check, the probe reads resident memory for that process from
`dumpsys meminfo`. It closes the pilot and requires the original database
digest after each run.

The [Apple probe](./measure-ios-start.md) uses the first display-link
target, a different endpoint. Keep the two series separate. The RSS
readings sample one point in each process. Neither the peak memory use
nor time from a touch to visible feedback has been measured here.
Treat the observed ranges as preliminary until the team approves
budgets and tests the minimum OS versions.

## Repeat on the lab Mac

Use the [Android fixture setup](./mobile-lab.md#transfer-closed-sqlite-files-on-android)
with a fresh, read-only, snapshot-free `Medium_Phone_API_36.1` instance.
Install the reviewed emulator and companion APKs into that disposable
instance. Run the measurement once per instance. The helper creates a
unique owner marker. Preserve existing test data and close only the
instance assigned to this test.

Set `VX_KIT_DIR`, `VX_KIT_NAME` and `VX_KIT_RECEIPT_SHA256` from the
reviewed Actions artifact and job summary. Set `VX_ANDROID_SERIAL` to
the dedicated emulator, and `VX_ANDROID_START_REPORT` to a new JSON
file in a private directory. For Notes, use `VX_NOTES_SEED` for the
closed, one-note synthetic seed from Android recovery and
`VX_NOTES_SEED_SHA256` for the verified `storage.sha256.seed`.
Todos starts at the signed-out workspace chooser with an empty database.
No Go service or port forwarding is needed for this timing check.

```sh
node -p 'process.versions.sqlite'
pnpm nx run @vx:measure:android-start
```

A lab with the reviewed source subset and Node 24 can also run
`node vx/tools/release/android-start.mjs` directly. Return only the
private JSON report and the SQLite version over the paired connection.

## Verify from the development Mac

Keep the same kit settings. Point `VX_LAB_REPORTS` to the verified Android
recovery reports and `VX_ANDROID_START_REPORT` to the received JSON.
For Todos, set `VX_ANDROID_SQLITE_VERSION` to the recorder's SQLite
version. The mini used 3.51.2. The verifier reproduces the expected bytes
in an isolated reference buffer. For Notes it uses the recovery seed
digest directly.

```sh
pnpm nx run @vx:verify:android-start
```

The verifier checks the selected kit, emulator and recovery records,
parses each activity result again, and recomputes the timing summary.
Keep the original reports outside Git.
