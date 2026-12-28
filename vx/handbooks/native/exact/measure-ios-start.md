# Measure Exact 3 startup on Apple simulators

Use a dedicated simulator and the same signed, installed GitHub Actions
kit that passed [standalone recovery](./mobile-lab.md#hosted-recovery-totals).
The [Nx command](../../../tools/release/ios-start.mjs) starts six fresh
processes. It checks the bundle, signature, selected simulator, ownership
of each process and expected UIKit labels. It does not install anything,
boot a device, log in or open a production database.

## Results on 28 December 2026

The mini ran one simulator at a time using the [Notes kit](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52317854284)
and [Todos kit](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52320920419).
The seven completed series cover **42 process launches**. Keep them
separate from the earlier 44 mobile recovery launches. Each report
passed the verifier in `60c5f98e` against the original kit and its
recovery records. The original Notes Duo seed was reused across models.

| Simulator                      | App   | Start after boot ready | First (ms) | Later median (ms) | Later range (ms) | Largest RSS sample (MiB) |
| ------------------------------ | ----- | ---------------------: | ---------: | ----------------: | ---------------: | -----------------------: |
| iPhone 17 Pro · 26.3           | Notes |                  4.6 s |        482 |               382 |          354–399 |                    167.2 |
| iPhone 17 Pro · 26.3           | Todos |                 39.0 s |        346 |               332 |          305–333 |                    150.3 |
| iPad Pro 11-inch M5 · 26.3     | Notes |                  4.0 s |        433 |               372 |          364–491 |                    168.3 |
| iPad Pro 11-inch M5 · 26.3     | Todos |                 43.6 s |        362 |               323 |          319–339 |                    151.2 |
| iPhone Duo · 27.3              | Notes |                  5.9 s |      1,657 |               571 |        456–1,818 |                    187.8 |
| iPhone Duo · 27.3              | Todos |                 62.8 s |        543 |               543 |          446–838 |                    169.7 |
| iPhone Duo · 27.3 · extra wait | Notes |                 46.9 s |      3,096 |             1,368 |        509–1,544 |                    187.7 |

The first column of timings measures the delay from the end of
`simctl bootstatus` to the start of the series. Notes ran first, then
Todos on the same boot. The additional Duo series ran Notes alone after
a separate boot with a 45-second wait. The earlier incomplete Duo attempt
timed out in `simctl launch` on its second process. The worker shut down
that simulator, discarded the partial run and started a new series.

The original Duo Notes recovery run took 7,955 ms on its first launch.
Neither repeat reached that value. Adding the wait did not reduce the
observed first launch. The mini had other users and variable CPU load.
These results cannot isolate the cause of the outlier or establish an
idle-host budget. Repeat on an otherwise idle machine before using this
data to set a limit.

## What the probe measures

- **First** measures a fresh process from launch to the first display-link
  target after Exact commits its first view. This excludes simulator boot
  and may precede the appearance of the expected label.
- **Later** uses five more processes. The probe waits 20 seconds after
  closing the first process and one second between subsequent launches.
  OS caches may remain warm. The verifier keeps the first result out of
  the median and rejects duplicate process IDs, repeated frame digests,
  viewport changes, invalid measurements and incomplete series.
- **RSS** is sampled with `ps` after the expected labels appear. The table
  reports the largest of six readings. Peak memory across the full
  lifetime and time from user input to display still require tracing.

## Run on the lab Mac

Use Node 24 and Xcode. Boot the dedicated simulator and confirm that
it has the [verified kit](./mobile-lab.md). Set the following variables
in the lab shell. Use private paths outside version control.

| Variable                                   | Value                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `VX_KIT_DIR`                               | Extracted, reviewed iOS artifact for one product                                                                                           |
| `VX_KIT_NAME` and `VX_KIT_RECEIPT_SHA256`  | Values from the matching Actions job summary                                                                                               |
| `EXACT_SIM` and `VX_LAB_FAMILY`            | Dedicated booted simulator UDID and one of `iphone`, `ipad`, `duo`                                                                         |
| `VX_IOS_START_REPORT`                      | A new JSON file path with an existing private parent directory                                                                             |
| `VX_NOTES_SEED` and `VX_NOTES_SEED_SHA256` | Notes only. A closed, synthetic, one-note `seed.sqlite` from recovery and the corresponding `storage.sha256.seed` from the verified report |

```sh
node -p 'process.versions.sqlite'
pnpm nx run @vx:measure:ios-start
```

The probe writes a private database copy per process. Notes opens a
single synthetic note. Todos opens the signed-out workspace chooser
against a new empty store. The probe requires identical database bytes
after each launch. A lab with the reviewed source subset and no workspace
dependencies can run `node vx/tools/release/ios-start.mjs` directly.
Keep a record of the device, boot order and time since boot with the report.
Shut down only the dedicated simulator that this test booted.

## Verify from the development Mac

Transfer the JSON over the paired private connection. Use the same kit
settings, family and Notes seed digest. Set `VX_LAB_REPORTS` to the directory
containing the verified four iOS recovery and fold reports for that kit.
Point `VX_IOS_START_REPORT` at the received JSON. Set
`VX_IOS_SQLITE_VERSION` for Todos to the value printed on the lab Mac.
This run used 3.51.2 on the mini and 3.53.4 on the development Mac.
The verifier reproduces the lab writer version in a disposable empty
reference buffer and compares the complete SHA-256 digest. It leaves
the measured database and the report unchanged.

```sh
pnpm nx run @vx:verify:ios-start
```

The verifier checks the original package, receipt, installation fingerprint,
model, runtime and recovery reports. It recalculates the summary from the six
individual readings. Only use evidence received from the trusted lab.
