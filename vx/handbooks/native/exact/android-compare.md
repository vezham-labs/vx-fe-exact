# Compare Exact 3 Android release builds

Use the [Android comparison](../../../../.github/workflows/exact3-android-compare.yml)
for standalone Todos, Notes and registered offline CRM. Keep this separate from the
[emulator workflow](./mobile-lab.md). The comparison compiles the release
profile with Exact's core renderer. It omits the lab's global cleartext
permission. The Todos comparison uses the standalone sign-in screen and
Kotlin account host. Its reserved `.invalid` HTTPS origins keep it separate
from real accounts and the local emulator broker. Notes stays offline.

[Run 52717390209](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52717390209) passed for both apps
on `fef921c6`. The [migration results](./migration.md#verified-migration-on-30-december-2026)
include the locally verified digests.

## Check the standalone inputs

Use the [pinned tools and Android libraries](./android-providers.md#run-the-checks).
Set `EXACT3`, `EXACT_TS_TOOLS_DIR` and `VX_EXACT3_LIBS` as described there.
From the frontend checkout run

```sh
pnpm nx run @vx:check-exact3-android-release --skipNxCache
```

The [runner](../../../tools/native/exact3-mobile.mjs) checks each Contract
in strict mode. For Todos and Notes it also inspects module operations
and runs the button tests. The worker stages the same sources again in a fresh directory. The second tree
must match every file, mode and digest in the first. This check needs
neither the Android SDK nor an emulator. Its JSON records mark both
`compiled` and `distributable` as false.

Use the [JVM and Go test](../connected-todos.md#verify-standalone-android-sign-in)
to exercise account switching and offline recovery. It uses the same Kotlin
sources and a simulated browser result. Keep the
[packaged sign-in checks](../connected-todos.md#verify-the-packaged-android-sign-in-flow)
open until an Android system browser and Keystore complete the flow with
an authorized test tenant.

## Run the comparison

1. For the engine review, start from a clean `upgrade/exact3-2027-01` checkout. Use `timeline` for the approved baseline. Run
   `pnpm nx run @vx:test:release --skipNxCache`.
2. Dispatch **Compare Exact 3 Android payloads** on GitHub Actions with that
   full commit. Wait for both samples and the comparison. If a run needs
   repeating, rerun all jobs. A report from a different attempt is rejected.
3. Keep both JSON report archives before their 14-day expiry. Check the
   workflow, branch, commit, job results and distinct runner names in GitHub.
   Match each ZIP SHA-256 to its artifact record and each extracted report
   SHA-256 to its sample job log. Keep the original JSON formatting.
4. From the reviewed checkout run the [verifier](../../../tools/release/exact3-android-evidence.mjs)
   with Node 24. Compare its output to the third job's log.

```sh
VX_STABLE_COHORT=1 node vx/tools/release/exact3-android-evidence.mjs "$(git rev-parse HEAD)" \
  "$reports/android-first-todos.json" "$reports/android-first-notes.json" "$reports/android-first-crm.json" \
  "$reports/android-second-todos.json" "$reports/android-second-notes.json" "$reports/android-second-crm.json"
```

## What is compared

Each [sample](../../../../.github/workflows/exact3-android-sample.yml) checks
out both pinned repositories on a fresh hosted runner. It runs the strict
Android checks for each product. It verifies the APK
signature, alignment, package ID, API levels and staged inputs.
For Todos and Notes it verifies the module operations and arm64 SQLite bytes.
For CRM the [offline packager](../../../tools/release/exact3-android-offline.mjs)
checks the pinned upstream builder, offline policy and manifest packager.
Both comparison and recovery use Exact’s `--offline` flag on the original
builder. Only `app.vezham.crm` qualifies. The build rejects cleartext and
requires a release profile for the registered CRM. The worker retains Exact's signing and verification steps, then
rejects any permission in the packaged manifest or AAPT output. It also
rejects the SQLite library. The comparison checks the packager digest on
both reports. Review the three digests and the final manifest on each
Exact upgrade. The engine checkout, Todos and Notes use their original files.
Three reports leave each runner. The disposable signer
and APKs stay on that runner.

For Todos, the [account check](../../../tools/release/android-account.mjs)
requires Internet permission, compares the packaged Kotlin implementation
digest with the one inspected before the build and checks the schema for
`present enter(workspace: string)`. Each report includes the public test
settings and both digests. The worker scans the DEX files for the two
HTTPS origins, client ID, callback, Auth Tab flag and Keystore provider.
It rejects the lab session route and sample account markers. The string
checks cover packaging only. They cannot establish that a browser or a
system credential store actually handled a request.

The verifier checks the staged sources and dependencies, Exact revision,
compiler versions, lockfiles and tool digests. For every APK member it compares
the path, order, uncompressed length, mode, compression method and SHA-256
of the complete uncompressed content. That includes the binary manifest,
DEX, native libraries, resource table, Contract plan and TypeScript bytecode.
The ZIP timestamps, padding and disposable signatures are outside this
comparison. A different executable byte, missing entry or additional resource
must fail the check.

Matching results cover the contents of the release-profile pilot APKs.
They do not cover Play App Bundles, distribution signing, an upgrade on
a device, service availability or database rollback.

## Local checks on 30 December 2026

The final preflight at `e0572a4d` matched the inputs recorded before
enforcing the standalone schema. Both Todo account cases and the Notes
draft case passed. The unchanged lab Contract also passed completion,
reopening and deletion. Use that run for functional coverage only.

Keep the [Nx targets](../../../project.json) and local evidence together.
The private folder `dist/release/e0572a4d2e57c8595271f9a3fcb895bf3e7bb178/android-preflight`
contains `summary.json`, both preflight logs, account recovery results,
the lab run, release tests, historical rejection and `SHA256SUMS`.

| App   | Files | Operations | SHA-256 of staged file records                                     |
| ----- | ----: | ---------: | ------------------------------------------------------------------ |
| Todos |    15 |          7 | `965400c8047edddc1d8504e79ecb5bcda79b868fff56cd0955c73c02e9a8b73c` |
| Notes |    12 |          2 | `9f7e655f23f16585e0ca6d5cb8de176cebd9076ae2460adfaa0b13e9eb129c52` |

The JVM rehearsal with Go `1e56b85` verified owner-only access, cancellation,
revocation and one server change after a schema 2 → 1 → 2 recovery.
The local suite passed 188 release tests. The packaged DEX tests used ZIP
fixtures. A hosted comparison of both standalone APKs is still required.

## Replay an earlier lab comparison

The previous hosted Todos builds used 11 files and the lab session
provider. The normal verifier rejects those reports, even when both
workers produced identical builds. Use the explicit offline mode to
review saved reports in their original order. For example, from the
[workspace access run](../hosted-builds.md#workspace-access-revision) use

```sh
revision=918fe437f9e96a6395322e1750fcd6227aabed7d
reports="dist/release/$revision/hosted/android"
node vx/tools/release/exact3-android-evidence.mjs --saved-lab "$revision" \
  "$reports/android-first-todos.json" "$reports/android-first-notes.json" \
  "$reports/android-second-todos.json" "$reports/android-second-notes.json"
```

This replay matched the two original digests. The standalone check also
rejected the actual lab schema returned by Exact. Hosted verification
always requires standalone evidence.

## Verified comparison on 29 December 2026

[Run 52389606220](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52389606220)
built both pilots on separate Ubuntu runners at
`ca16eb360128e36e0e73d6c6270ad31225bfebab`, attempt 1. A third runner
compared the four reports. Local verification matched both archive hashes
to GitHub, each JSON hash to its job log and the comparison to the third
job's output.

| Product | Staged files | APK members | SHA-256 of build record                                            |
| ------- | -----------: | ----------: | ------------------------------------------------------------------ |
| Todos   |           11 |          11 | `e927283b4b3696dbd987785b2ef4bd8a9a535f09be3720d5eb267477c8954f0f` |
| Notes   |           12 |          11 | `e528bf33ee43a24898917607b0fba2757f322b8649df4f45052691aa95902d39` |

Each row covers the toolchain, source inputs and ordered APK members.
The four APK file hashes were distinct. Both sets of [emulator inputs](./mobile-lab.md#android-emulator-recovery-after-both-fixes)
also matched the staged sources at `4d95c076`. Release artifacts have a
different network policy from the emulator kits. Only the latter ran in the lab.

The local verifier rejected 31 altered report sets. These included changes
to each of the 22 member hashes, source changes, different compilers,
duplicate archives, a repeated build ID, reused runner and a different
attempt. The tests recomputed the affected build digests and verified the
unaltered set again afterward.
