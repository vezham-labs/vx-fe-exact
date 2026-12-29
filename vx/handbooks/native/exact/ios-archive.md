# Rehearse the Connected Todos iOS archive

Use this check to compare two independent, unsigned builds for iPhone
and iPad. It builds the standalone account host with the Swift store,
shared TypeScript and Contract view. Use the [simulator kit](./mobile-lab.md)
for interactive testing.

## Check the inputs on a Mac

Use the [pinned checkout and tools](./migration.md#run-the-local-pilot)
and Python 3.9 or later. From the frontend root run

```sh
pnpm nx run @vx:check-exact3-ios-archive --skipNxCache
```

The [preflight](../../../tools/release/ios-archive.mjs) uses fixed
`.invalid` origins, a public test client and the synthetic prefix
`TESTTEAM01`. It ignores deployment settings. The command stages the
standalone host in a private directory and runs the compiler on a separate
copy. It discards both directories when done.

At the pinned revision the [direct release command](../connected-todos.md#prepare-a-standalone-apple-account-build)
returns a blocked plan with exit code zero. The preflight accepts only the
specific request for a per-app catalogue link. It checks the development
plan against the release plan, including their Contract digests, Swift module,
public settings and generated privacy manifests. The
[worker checks](../../../tools/release/ios-worker.py) confirm the opaque
1024-pixel icon, app-only Keychain request and unsigned Xcode project
settings for iOS 17 and both device families. The preflight produces
no device binary.

## Run the comparison on GitHub

Select [Compare unsigned Todos iOS rehearsals](../../../../.github/workflows/exact3-ios-rehearsal.yml)
on `timeline`. Enter the full SHA currently at the tip of the reviewed branch.
The workflow requests one hosted Mac at a time. After the first job
saves its report and succeeds, the second builds from a fresh checkout
on a separate runner. This reduces the number of Macs needed at once.
It can take twice as long when both runners would have been available.

Both jobs must succeed in the same run and attempt. If GitHub cannot
assign a Mac, rerun the entire workflow. Never combine reports from
separate runs. The default uses Apple silicon. For two Intel Macs,
select `use_intel` or run

```sh
gh workflow run exact3-ios-rehearsal.yml --ref timeline \
  -f commit="$(git rev-parse HEAD)" -f use_intel=true
```

Each [job](../../../../.github/workflows/exact3-ios-sample.yml) runs
[Exact's iOS worker](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/toolchain/mobile_worker.py)
in rehearsal mode. The worker links the app-specific catalogue for
`aarch64-apple-ios`, packages the executable and icon with Xcode, and
checks the dSYM against the executable UUID. It never receives signing
credentials. The generated privacy manifest is a test input. Review
the app and its dependencies separately before distribution.

Keep the two plan digests separate. The [CLI](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/apple/stamp/src/classify.rs#L244-L285)
records `inputs.plan` before the [Apple linker](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/apple/tool/src/build/origin.rs#L85-L110)
selects native scroll views. The worker checks the resulting `hello.plan`
against the device compiler receipt. The verifier checks the sealed archive
and the packaged file against `linkedPlan`. Each digest must match its
counterpart in the other build.

The verifier checks the worker inventory, app identity, device SDK,
minimum OS, arm64 slice, linked plan, requested Keychain group, callback,
`auth.redirect` grant and seven store operations. Both archives must have
matching toolchains, source hashes, build inputs, symbol UUIDs and complete
unsigned application manifests. The comparison includes the executable,
every resource and file modes. Archive timestamps and dSYM bytes stay
outside the application comparison. Each report records its own worker
receipt and symbol digests.

## Retain the proof

Only the JSON reports are uploaded. The archives and dSYMs remain on the
disposable runners. Within 14 days of a successful comparison, follow the
[hosted verification procedure](../hosted-builds.md#collect-and-verify)
with `VX_RELEASE_PLATFORM=ios`. Keep `ios-first.json`, `ios-second.json` and
`verification.json` together. To repeat the application comparison offline,
use the full reviewed commit and the saved files in slot order.

```sh
node vx/tools/release/ios-evidence.mjs "$VX_RELEASE_COMMIT" \
  "$VX_RELEASE_REPORTS/ios-first.json" "$VX_RELEASE_REPORTS/ios-second.json"
```

An offline comparison cannot establish GitHub provenance on its own.
A successful rehearsal cannot be signed for distribution or installed
as a test kit. Before opening a cohort, use reviewed tenant settings,
verify [the signed application](../connected-todos.md#inspect-an-already-signed-app),
exercise a real browser callback and Keychain access, and repeat
[the rollback and performance checks](../rollout.md#10-release-and-roll-back-the-first-cohort).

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
