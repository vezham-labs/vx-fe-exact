# Compare unsigned iOS archives

Use the [combined Xcode Cloud workflow](./mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
to compare standalone Connected Todos, Vezham Notes and registered CRM
for arm64 iPhone and iPad. Both Macs must produce matching results in
one build. The older GitHub instructions below describe two-product evidence. Use the
[simulator kit](./mobile-lab.md) for interactive testing.

## Check the inputs on a Mac

Use the [pinned checkout and tools](./migration.md#run-the-local-pilot)
and Python 3.9 or later. From the frontend root run

```sh
VX_STABLE_COHORT=1 pnpm nx run @vx:check-exact3-ios-archive --skipNxCache
```

The [preflight](../../../tools/release/ios-archive.mjs) prints one JSON
record per app. Require all three products and a successful exit. Each app
gets its own private directory and a separate compiler copy. The command
discards its temporary directories after each check.

| App             | Swift provider                                   | Account settings                                                                                                                                    |
| --------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connected Todos | `local/todo-store` with seven operations         | The only capability is `auth.redirect`. The callback uses the app ID. The rehearsal uses `.invalid` origins, a public test client and `TESTTEAM01`. |
| Vezham Notes    | `local/notebook` with `readBook` and `writeBook` | The local editor has no sign-in capability, callback or Vezham account settings.                                                                    |

Registered CRM requires the single plan grant `storage.persist`. It has no linked native module, sign-in grant or Keychain group. The worker packages the existing CRM icon as an opaque 1024-pixel PNG.

Exact requests a private Keychain group for each app with a local module.
The [pinned implementation](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/apple/stamp/src/plist.rs#L893-L936)
explains why the group appears even for Notes. Reject shared groups and
any identifier other than the app’s own prefixed bundle ID.

At the pinned revision the [direct release command](../connected-todos.md#prepare-a-standalone-apple-account-build)
returns a blocked plan with exit code zero. The preflight accepts only the
specific request for a per-app catalogue link. It checks the development
plan against the release plan, including their Contract digests, Swift module,
public settings and generated privacy manifests. In [the current engine](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/apple/stamp/src/plist.rs#L1234-L1292), the development image reader adds file timestamp and system boot time reasons. The blocked release plan has no host template. In that plan Todos and Notes declare no accessed API categories and offline CRM declares the file timestamp reason for persistent storage. The [verifier](../../../tools/release/ios-rehearsal.mjs) pins the exact output for each profile and product. These are unsigned test inputs. Any distribution needs separate review of the final linked app and dependencies.

For the offline CRM development plan, `module_link` covers the TypeScript runtime and custom data sources. Require only those two link reasons and the single `storage.persist` grant. The direct release plan must still be blocked on the catalogue link.

The
[worker checks](../../../tools/release/ios-worker.py) confirm the opaque
1024-pixel icon, app-only Keychain request and unsigned Xcode project
settings for iOS 17 and both device families. The preflight produces
no device binary.

## Choose a build provider

Use the [combined Xcode Cloud comparison](./mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
for unsigned Mac and iOS builds while the team has included hours.
Verify both original logs using `VX_STABLE_COHORT=1 pnpm nx run @vx:verify:xcode-cloud:apple --skipNxCache`.
Check the [compute budget](./mac-release.md#budget-for-apple-builds).
Keep both samples in a single Apple build on one revision. Follow the
[build provider policy](../stable.md#build-providers).

## Historical GitHub comparison

These commands document earlier runs. Use Xcode Cloud for new Apple builds.

Select [Compare unsigned Todos and Notes iOS rehearsals](../../../../.github/workflows/exact3-ios-rehearsal.yml)
on `timeline`. Enter the full SHA currently at the tip of the reviewed branch.
The workflow requests one hosted Mac at a time. Each job prepares the
tools once, builds Todos, clears its staging directory, then builds Notes.
It saves one report after both inspections succeed. The second job starts
from a fresh checkout on another runner. Each job has a four-hour limit.

Both jobs must succeed in the same run and attempt. If GitHub cannot
assign a Mac, rerun the entire workflow. Never combine reports from
separate runs. The default uses Apple silicon. For two Intel Macs,
select `use_intel` or run

```sh
gh workflow run exact3-ios-rehearsal.yml --ref timeline \
  -f commit="$(git rev-parse HEAD)" -f use_intel=true
```

Each [job](../../../../.github/workflows/exact3-ios-sample.yml) runs
[Exact's iOS worker](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/toolchain/mobile_worker.py)
in rehearsal mode. The worker links the app-specific catalogue for
`aarch64-apple-ios`, packages the executable and icon with Xcode, and
checks the dSYM against the executable UUID. It never receives signing
credentials. The generated privacy manifest is a test input. Review
the app and its dependencies separately before distribution.

Keep the two plan digests separate. The [CLI](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/apple/stamp/src/classify.rs#L216-L232)
records `inputs.plan` before the [Apple linker](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/apple/tool/src/build/origin.rs#L146-L159)
selects native scroll views. The worker checks the resulting `hello.plan`
against the device compiler receipt. The verifier checks the sealed archive
and the packaged file against `linkedPlan`. Each digest must match its
counterpart in the other build.

The verifier checks the worker inventory, app identity, device SDK,
minimum OS, arm64 slice, linked plan, private Keychain request and each
app’s capabilities and Swift operations. Within a job the apps use one
toolchain and have distinct source hashes, worker receipts and executable
UUIDs. Across jobs each app must match its counterpart on the toolchain,
source, build inputs, symbol UUID and every unsigned file and mode.
Archive timestamps and dSYM bytes stay outside the application comparison.
Both reports retain the receipt and symbol digests for each app.

## Retain the proof

The historical GitHub workflow uploads only the JSON reports. The archives and dSYMs remain on the
disposable runners. Within 14 days of a successful comparison, follow the
[hosted verification procedure](../hosted-builds.md#collect-and-verify)
with `VX_RELEASE_PLATFORM=ios`. Keep `ios-first.json`, `ios-second.json` and
`verification.json` together. To repeat the application comparison offline,
use the full reviewed commit and the saved files in slot order.

```sh
node vx/tools/release/ios-evidence.mjs "$VX_RELEASE_COMMIT" \
  "$VX_RELEASE_REPORTS/ios-first.json" "$VX_RELEASE_REPORTS/ios-second.json"
```

Each current report contains `products.todos` and `products.notes`.
The hosted verifier requires one comparison digest for each app in the
job log and retains both in `verification.json`. A partial run cannot pass.

To replay the [saved Todos-only comparison](#verified-ios-comparison-on-30-december-2026),
set `VX_RELEASE_COMMIT` to the original revision, point `VX_RELEASE_REPORTS`
at that pair and run the following command offline. The hosted check
always requires both apps.

```sh
node vx/tools/release/ios-evidence.mjs "$VX_RELEASE_COMMIT" --todos-only \
  "$VX_RELEASE_REPORTS/ios-first.json" "$VX_RELEASE_REPORTS/ios-second.json"
```

An offline comparison cannot establish GitHub provenance on its own.
A successful rehearsal cannot be signed for distribution or installed
as a test kit. Before opening a cohort, use reviewed tenant settings,
verify [the signed application](../connected-todos.md#inspect-an-already-signed-app),
exercise a real browser callback and Keychain access, and repeat
[the rollback and performance checks](../rollout.md#10-release-and-roll-back-the-first-cohort).

## Two-app preflight on 30 December 2026

The uncached Nx check passed for both apps at `dae9c42a`. A second run
from a clean source export with the workflow changes reproduced all five
input hashes per app. The [Notes archive icon](../../../../apps/notes-native/assets/notes.png)
decoded to exactly the same pixels as the [web icon](../../../../apps/notes/public/icons/icon-1024x1024.png)
after lossless conversion to opaque RGB.

All 180 release tests passed locally, including the comparison command
with test reports. The original Todos reports reproduced their saved
digest in historical mode and failed the two-app check. The
[hosted run](#verified-todos-and-notes-comparison-on-30-december-2026) subsequently passed for both apps.

## Local checks on 29 December 2026

At `e2fa7a38` all 164 release tests passed. Three local preflights across
the initial and updated runner code agreed on the staged source and plan.
A separate rejection test used temporary archive fixtures. It refused a
debug entitlement, a non-rehearsal input, an extra Keychain group, changed
source, the wrong platform, a Mac executable with iOS metadata, modified
Contract bytes and a mismatched worker approval. The hosted verifier also
refused a pending job without saving reports. These checks cover inputs
and rejection paths. A successful hosted comparison requires two complete
device builds.

### Object timestamps and the executable UUID

In [run 52536025496](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52536025496)
at `4b8159c7` both Intel workers produced arm64 archives. The source,
toolchain, both plans and nine resources matched. The two 8,234,824-byte
executables had different hashes and UUIDs. The comparison failed.
Keep this run out of release evidence.

A [Mac linker test](../../../tools/release/exact3-symbols.test.mjs)
uses two copies of one object file with different modification times.
The iOS archive step now sets `ZERO_AR_DATE=1` as the Mac build does.
The comparison still requires the full executable bytes and UUID to match.

## Matching files in separate runs on 29 December 2026

These separate runs did not qualify. At `6e3806cc` all 165 local
release tests and the [nine QA jobs](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52553690213)
passed. The [first Apple silicon sample](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52556874698/job/162613556120)
built and inspected an unsigned Connected Todos archive with Xcode 26.6
(17F113). It targeted arm64 iPhoneOS with iPhone and iPad support.

The local review matched the runner identity, GitHub ZIP checksum, report
hash in the build log and all staged inputs from a clean export. The report
lists ten application files and executable UUID `4BC77D83-8A7E-3632-9F0F-ABF098CA3A69`.
Its JSON SHA-256 is `12d396f7c5c8d33157359869db52673542c368f08ee6aa8477e633d68d6515ca`.

Across the [first Intel pair](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52553690898),
[Apple silicon pair](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52556874698),
[Apple silicon retry](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52564124244)
and [Intel retry](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52567119568),
seven jobs ended without runner assignment. Each ran zero steps.

In [run 52573142088](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52573142088)
GitHub cancelled the first job after 15 minutes without a runner,
citing macOS capacity. The [second job](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52573142088/job/162670226403)
succeeded. The comparison failed because only one job produced a report.

The new report matched its job log, ZIP checksum, runner and staged inputs.
Its SHA-256 was `db2641b1042255de76fe012c7c0b26a47da0648926bdaa79c4202bc3df7b2d2e`. The two successful
jobs used distinct Apple silicon runners and build IDs. All ten files
matched byte for byte, including the executable. File modes, executable
UUID, linked plan, toolchain and inputs also matched. Both reports gave
the same build digest, `379ec8d1a4fb1f832d938f79fee91b16e13c714c78e23699de10fa54e684bf18`.

These results help diagnose the earlier linker mismatch. The verifier
correctly rejected the reports together because they came from separate
runs. Both used test settings. Neither installed an app.

The change at `4abb11be` requests the second Mac after the first
succeeds. All 168 release tests passed locally.

## Verified iOS comparison on 30 December 2026

At `918fe437f9e96a6395322e1750fcd6227aabed7d` the
[Apple silicon attempt](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581641299)
ended without a runner. The [Intel comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52584758849)
passed on attempt 1. Two distinct Intel Macs built the arm64 iPhone and
iPad application in sequence with Xcode 26.6 (17F113). The comparison
matched all ten files, their modes, both plans, the toolchain and the five
staged inputs. The executable was 8,234,824 bytes with UUID
`0D3B67CD-E1E5-31B9-9BDB-2B6264B15FA3`.

| Report                                                                                         | SHA-256                                                            |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [First](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52584758849/job/162710647333)  | `540413f7fcafed506e07c83f9b00d00f00c9338fd9b5bdf83dc2da8334465aa9` |
| [Second](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52584758849/job/162769466730) | `02c53bd88d3e760755431095e50ec09d81f99e9103765831089ac760bef1c020` |

The [local verifier](../hosted-builds.md#collect-and-verify) with the
`1458762a` worker log checks confirmed the GitHub ZIP checksums, runner
identities and report hashes in the two build logs and comparison log.
The offline replay returned the same build digest,
`77c6b6c61001b45dcb8952b47d51b0268fc7c376d923eaee2d4a67c4b69dc852`.
A clean export of the reviewed source reproduced all five input hashes.

This covers the unsigned Connected Todos archive with test settings.
Signing, installation, provisioned Keychain access and rollback on a
device require their own evidence.

## Verified Todos and Notes comparison on 30 December 2026

[Run 52638558826](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52638558826)
passed on attempt 1 at `d49f22641f0989db959f93752e9655f70ec673d9`.
Two independent Intel Macs used Xcode 26.6 (17F113) to build unsigned
arm64 iPhone and iPad apps. The [first job](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52638558826/job/162894324202)
took 1h 59m 10s and the [second](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52638558826/job/162952987877)
took 1h 41m 28s. The [comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52638558826/job/162998809655)
completed the workflow in 3h 41m 09s. The first job started six seconds after
dispatch and the second seven seconds after the first finished. Tool setup
and archive builds accounted for most of the elapsed time.

| Standalone app  | Executable bytes | Build SHA-256                                                      |
| --------------- | ---------------: | ------------------------------------------------------------------ |
| Connected Todos |        8,234,824 | `2beaa4372d2a3683dd09558e551eef65ce8d96a6d58d15c6e335df15fee47a44` |
| Vezham Notes    |        7,959,232 | `d7c27133017cfbd2bd3174cafa3f86418bd95ab152b6c99df92eff91d1b7df48` |

Both builds of each app matched on all ten application files, permissions,
toolchain, linked plan and executable UUID. The five input hashes for each
app matched the separate local preflight. The offline replay returned
the same two build digests.

[Push QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52638559256)
and [scheduled QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52666412426)
both passed on this revision. GitHub attached their summary checks to the
comparison. Use the [updated verifier](../hosted-builds.md#collect-and-verify)
to check both entries separately. The verifier on the build revision
expects exactly three entries and rejects this run. All 181 local release
tests passed with the updated verifier. The saved proof includes the two
ZIP checksums, producing jobs, report hashes, comparison job and QA check IDs.

After verification GitHub attached a failing summary from a
[separate scheduled release](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52672482044).
Nx found no baseline version tag for `@vx/reminders` during workspace
versioning. Publishing had not started.

A fresh collection with verifier `c24ca00e` matched both original JSON
reports byte for byte, including the earlier proof of both app digests.
The [failed summary](https://github.com/vezham-labs/vx-fe-exact/runs/163007292245)
kept the Nx command at exit code 1. The [diagnostic](../hosted-builds.md#when-a-release-check-fails-on-the-same-commit)
recorded the failure separately and produced no `verification.json`.
The original review remains unchanged.

All 190 release tests passed. The [web control](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581650402)
passed fresh verification with both original files unchanged. The older
[Android reports](./android-compare.md#replay-an-earlier-lab-comparison)
matched in historical mode only. The current check correctly refused
the missing standalone sign-in evidence and saved no diagnostic.

These results cover unsigned packaging with test account settings for
Todos and local storage for Notes. No signing or installation took place.
The [Xcode Cloud trial](./mac-release.md#apple-silicon-trial-on-30-december-2026)
covered macOS. See the [three-product qualification](../qualification.md) for the later combined comparison.
