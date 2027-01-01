# Exact 3 upgrade review

## v1.1 candidate

The review branch is [`upgrade/exact3-2027-01`](https://github.com/vezham-labs/vx-fe-exact/tree/upgrade/exact3-2027-01). Its [engine pin](https://github.com/expo/exact/commit/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9) advances from `c4ad1946` to `55ff8f57`. Keep protocol 3, the registered application IDs and the existing Vx Native CLI. The engine SHA remains mandatory even when the protocol matches. Keep `timeline` on the approved v1.0 engine during review.

## v1.0.1 compatibility checks

Start from [the approved v1.0 checkout](https://github.com/vezham-labs/vx-fe-exact/commit/15de1a104fc2e2b8d3c414e1759a065c4f4e93c7) and keep the [approval record](./v1.0-internal.json) and RC.6 lock unchanged. The first check covers the historical approval, its 24 distinct recovery digests and its framework lock. The second exercises the three Native Go source edits against an independent checkout. It reads committed files, applies the transforms in a disposable directory and never builds the candidate.

```sh
pnpm nx run native-go:test-host --skipNxCache
EXACT3="$candidate_checkout" VX_CANDIDATE="$reviewed_exact_sha" \
  pnpm nx run native-go:check-upgrade --skipNxCache
```

Use a full 40-character revision. Without `VX_CANDIDATE` the check requires the workspace pin. Run it before installing or building an SDK. Keep all changes on the upgrade branch during review. A passing source check does not prove the host starts or retains work. Compare installed behavior and recovery under the new engine before approving a replacement. Performance tuning and distribution remain deferred.

## Host and packaging changes

- **Mac.** Bind each development source table to the decoded plan. Load locations from the active session. Refuse a corrupt table or a table from another Contract while preserving the current task.
- **iPhone and iPad.** The simulator overlay supplies the current preview's source table, plan and bytecode. The [Xcode Cloud procedure](./exact/native-go-ios.md#xcode-cloud-upgrade-kit) builds the host and XCTest observer without device distribution.
- **Android.** Update both plan readers and the shared app selection. The compiler must report zero direct application calls and zero module streams for an isolated preview.
- **Offline CRM.** Use Exact's [offline build](./exact/android-compare.md) for `app.vezham.crm`. Check the pinned builder and the final manifest independently. Reject network permissions. Keep the connected CRM lab outside this proof.

## Verification procedure

Use [the candidate checkout](./exact/migration.md#run-the-local-pilot) and the pins from this branch. Set up the [local Go fixture and Kotlin libraries](./exact/android-providers.md) before provider tests. Run on a clean revision.

```sh
pnpm nx run-many -p native-go -t doctor inventory test-host test-launchers check-upgrade --skipNxCache
pnpm nx run @vx:test:release --skipNxCache
pnpm nx run native-go:test-mac --skipNxCache
pnpm nx run-many -p todos-native notes-native crm-native -t test-web --skipNxCache
# Set CRM_RESTORE_EXACT3 to the approved v1.0 SDK before this check.
pnpm nx run crm-native:test-restore-web --skipNxCache
VX_LAB_REGISTERED=crm VX_LAB_TITLE="Vezham CRM" pnpm nx run-many -p native-go -t check-ios check-android --parallel=2 --skipNxCache
pnpm nx run @vx:test:exact3-apple-providers --skipNxCache
pnpm nx run @vx:test:exact3-providers --skipNxCache
pnpm nx run @vx:check-exact3-android-release --skipNxCache
```

Require [paired lab receipts](./exact/native-go.md#verify-another-project-on-mobile) from one revision. Check iPhone 17 Pro, iPad Pro, Duo with fold measurements and Android in distinct sessions. Record build results separately from live observations. The CRM preview checks registration and its heading. The standalone app owns persistent draft tests.

## Verification on 1 January 2027

[GitHub QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53133005004) passed on [`791733da`](https://github.com/vezham-labs/vx-fe-exact/commit/791733daecea1a93c8056886f51ebe0edadd4cb3). An earlier QA run identified a cycle between Native Go and the release tooling. Both now use the shared Xcode context reader. Local checks passed for all 72 host tests and 224 release tests. The registered CRM source checks passed seven Android loopback updates and 14 accepted and 119 rejected Swift payloads.

The [Android comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53130778392) used an earlier branch revision `d657f601`. Two runners independently compiled each product with the release profile. The local verifier matched both archive digests, six individual report hashes and the three normalized build records against the job logs.

| Android app | Build record SHA-256                                               |
| ----------- | ------------------------------------------------------------------ |
| Todos       | `527ea0f2251cc0ba8ca2909a8ea86b90bd9bb4599c459bf941a3d93e43b884bb` |
| Notes       | `8b209e06808464ac6fa1d73a6c6f532e7ed7a5fc5cdc246edf3f6b98f071cf11` |
| Offline CRM | `0bec4c8762631fc398e53146bbb18558ce8054fa4c3086b7ef4d8281f6ffee57` |

Swift and Kotlin providers passed SQLite rollback, workspace isolation and revocation against the loopback Go service. All three products passed their local browser tests. The [CRM restore test](./crm.md#offline-drafts) caught a different historical site digest when compiled with the candidate. Rebuilding both earlier clients with the original v1.0 SDK reproduced the two [approved hashes](./v1.0-internal.json). The candidate site `969af93b7a43c83c6f841df100754ce3ce317de1e66b2ff8cb14026134939684` recovered both saved and unsent notes after visiting each earlier version.

## Back out the candidate

Return to a clean `timeline` worktree and its original Exact checkout. Point `EXACT3` and any tool or template cache overrides back to the matching versions. Run `native-go:doctor` and `native-go:inventory`. Use only the [approved recovery kits](./qualification.md#internal-approval) for v1.0. Retain the original approval and recovery digests. No branch merge, distribution or replacement of the approved recovery kits is part of this review.
