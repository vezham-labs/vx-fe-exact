# Compare Exact 3 Android release builds

Use the [Android comparison](../../../../.github/workflows/exact3-android-compare.yml)
for the standalone Todos and Notes pilots. Keep this separate from the
[emulator workflow](./mobile-lab.md). The comparison compiles the release
profile with Exact's core renderer. It omits the lab's global cleartext
permission. The Todos provider still targets a disposable loopback service.
Use a deployment-specific HTTPS provider and approved identities before
considering a production rollout.

## Run the comparison

1. Start from a clean, reviewed `timeline` checkout. Run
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
node vx/tools/release/exact3-android-evidence.mjs "$(git rev-parse HEAD)" \
  "$reports/android-first-todos.json" "$reports/android-first-notes.json" \
  "$reports/android-second-todos.json" "$reports/android-second-notes.json"
```

## What is compared

Each [sample](../../../../.github/workflows/exact3-android-sample.yml) checks
out both pinned repositories on a fresh hosted runner. It runs the strict
Android checks and Contract cases for each product. It verifies the APK
signature, alignment, package ID, API levels, module operations and arm64
SQLite bytes. Only two reports leave each runner. The disposable signer
and APKs stay on that runner.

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
