# Rehearse a native rollback

Use these kits only for the [three approved internal products](./qualification.md#internal-approval). `vezham-native` owns recovery. Keep the private kits and their independent checksums until a replacement passes the same restore exercise and has been retrieved from private storage.

**Save Notes before switching versions.** Only saved entries belong to the notebook. Preserve the original operation IDs for queued Todos changes and confirm a single receipt per write after replay.

## What the kits establish

Each kit contains `recovery.json` and six files. Each product has two builds with the same registered ID. The current build uses the frontend revision in the receipt. The previous build uses [pinned client inputs](../../tools/release/recovery-inputs.mjs) with the reviewed Exact 3 compiler and current host bindings.

| Product | Previous client inputs       | Recovery check                                                                                            |
| ------- | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Todos   | `fbbe3428` view and adapter  | Preserve the queue, add a second task in the older client, then sync both exactly once.                   |
| Notes   | `b4b17a26` view and controls | Read the first local note, write another through the older client, then see both on return.               |
| CRM     | `277d5f36` view and adapter  | Recover the saved note and unsent draft after returning. Discard only the draft and check the saved note. |

These pairs test client compatibility. They cannot establish the behavior of an original historical binary, an older host runtime, a production signing identity or a physical device. Keep the [four-platform build comparison](./qualification.md) and [service recovery](./service-recovery.md) as separate evidence.

**CRM has a limited fallback.** Its earlier client runs in memory. It cannot show the current client's saved note or draft. Any edits made there disappear when that process ends. If a rollback becomes necessary, stop editing, preserve the app's data and restore the durable client before resuming work. A successful round trip proves that the earlier client leaves that data intact. The current client is the first approved durable baseline. Keep it available throughout the exercise.

## Match each pilot to its evidence

Use the [v1.0 record](./v1.0-internal.json) to select each product’s `recoverySha256` pair. The web values identify site file manifests. Each native value identifies one package inside a verified archive. To verify the [1 January results](./qualification.md#native-recovery-pairs), match the IDs in each product’s `vezham.json` to both versions on each of the four platforms. The three pilots have 24 distinct recovery artifacts. The six Exact web sites contain 30 files in total. Each of the 18 native packages has a matching Mac or mobile run. Use the individual product records below to trace a result back to its source.

| Platform       | Frontend used for packaging | Where to find each version and digest                                                                                                                    |
| -------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact web      | `a6f67b36`                  | In `sites.json`, select `apps[product]` and compare `candidate` and `restore`. Each `digest` covers the site’s file manifest.                            |
| macOS          | `a0194f6c`                  | In `macos.zip`, match both entries in `recovery/recovery.json` to `macos/<product>.json` in the evidence archive by package SHA-256 and executable UUID. |
| iOS and iPadOS | `a0194f6c`                  | In `ios.zip`, match both package hashes in `recovery/recovery.json` to the `seed`, `older` and `return` phases in the iPhone, iPad and Duo reports.      |
| Android        | `7a86727d`                  | In `android.zip`, match the two APK hashes in `recovery.json` to the three phases in `mobile/android.json`. Check the signing certificate on each APK.   |

For native pairs, `identity.commit` records the packaging checkout. Each package’s `client` records the revision supplying the client inputs. The pilot source directories, shared products and native components were unchanged across the three packaging revisions. Keep those revisions distinct when reviewing the [release records](./registry.md#manifest-contract). A handbook commit, the grouped React digest or an outer ZIP hash cannot identify an individual app build.

## Build and collect

1. Start the manual **Exact 3 private native recovery** workflow in Xcode Cloud on the reviewed `timeline` revision. Set `VX_REVIEWED_COMMIT` to its full hash and `VX_XCODE_RECOVERY=1`. Leave `VX_XCODE_INCLUDE_IOS` unset. The two build actions use the ConnectedTodos project. `ExactMacFirst` exports macOS apps. `ExactMacSecond` exports arm64 simulator apps. Both use the macOS build action and neither archives for distribution.
2. Download each action's Build Products and Logs. Take `Release/NativeRecovery.zip` from the matching product. Its SHA-256 must match both `VX_KIT_ARCHIVE` and `VX_RECOVERY_OUTPUT`. Confirm the build, workflow, scheme and commit. Keep the two archives distinct.
3. For Android, review and pin the full frontend revision in the private **Private Android recovery** workflow. Dispatch from `main`. Retrieve the matching run and attempt before expiry and verify the original ZIP against GitHub's artifact digest. Keep all six APKs from that one job. The job uses one temporary emulator signing key. A new job creates a different key. Do not export the key or mix jobs.
4. Compare all six `VX_KIT_FILE` digests and `VX_KIT_INDEX` with the provider output. Retain the original archives with their provider identities and hashes in private storage. Download them again and compare bytes before relying on them. Keep signing keys, test databases, account details and unfiltered logs out of releases and Git.

## Check a retained kit

Verify the archive digest against the retained independent record before extracting it into a new private folder. For Apple, use the inner `recovery` folder. For Android, use the extraction root. Supply the full frontend hash, the target (`macos`, `ios` or `android`) and the index hash from the provider record. Never take the expected values from the file being checked.

```sh
export VX_RECOVERY_DIR="$absolute_directory_containing_recovery_json"
export VX_RECOVERY_TARGET="$target"
export VX_RECOVERY_SOURCE="$reviewed_frontend_commit"
export VX_RECOVERY_INDEX="$trusted_index_sha256"
pnpm nx run @vx:verify:native-recovery --skipNxCache
```

Expect `verifiedFiles` to equal six. The uncached task reads the receipt and checks the pinned compiler, provider, target, revision, client references, application IDs, file set and digests. It runs no package code from the kit. Inspect actual bundle IDs, platform, modules, permissions and signatures before launch. Stop on any mismatch.

## Exercise the pair

Use a fresh isolated profile with synthetic records. Check each installed payload against its receipt. Launch current, write a pending edit and close. Replace the client in place with previous. Never uninstall or clear storage between versions. Check the earlier behavior in the table, close, reinstall current and verify the restored data.

- On macOS keep the original archives unchanged. Use disposable copies, a private settings directory and the same SQLite path across launches. If a local ad hoc signature is required, check the executable UUID before and after. Keep the original unsigned hashes.
- On an Apple simulator verify the app ID and bundle contents after each install. For SQLite clients compare the closed database across replacement. On Duo check the restored draft through closed, intermediate, fully open and closed states in one process.
- On Android use a disposable arm64 emulator. Verify the certificate on all APKs, check installed APK hashes and use `adb install -r` on the selected emulator for both replacements. Check that registered CRM requests no permissions.

Keep a separate result for each host, OS, product and pair, including any failed attempts. A missing client, a fresh data container, an unexpected permission, a lost edit or a duplicate write blocks acceptance. Preserve the failure and repeat the affected exercise with a checked replacement. A build receipt alone cannot approve a rollout.

## Verify a mobile trial

Run the receipt check above first and keep its four exports. From the lab collect the original `passed.json` and the SHA-256 printed by the test runner. For the outer kit digest, use the Apple `VX_KIT_ARCHIVE` line or the private GitHub artifact digest. Use the digest of the complete ZIP, independently of the inner `recovery.json` digest.

```sh
export VX_TRIAL_FAMILY=iphone  # iphone, ipad, duo or android
export VX_TRIAL_REPORT="$absolute_path_to_passed_json"
export VX_TRIAL_SHA256="$trusted_runner_report_sha256"
export VX_RECOVERY_ARCHIVE_SHA256="$trusted_provider_archive_sha256"
pnpm nx run @vx:verify:native-trial --skipNxCache
```

This target verifies the files again, then checks the device family, provider, source, archive, launch order and package digest on every observation. Use the standalone runner's report. A Native Go interaction report covers a different application and cannot qualify a standalone install.

| Target           | Distinct launches |  Checks | Extra observations                                                                                                             |
| ---------------- | ----------------: | ------: | ------------------------------------------------------------------------------------------------------------------------------ |
| iPhone and iPad  |           10 each | 11 each | Discard the CRM draft and check that it stays gone after reopening.                                                            |
| Duo              |                10 |      14 | Check the same CRM process at 0°, 130°, 180° and 0°. Both open widths must exceed the closed width.                            |
| Android emulator |                 9 |       9 | Verify all replacements in place, including the saved CRM note and its newer draft. Android checks discard in the same launch. |

Review the original installation and UI observations as well. The report check can detect a swapped kit, an omitted phase or inconsistent observations. Its result alone cannot demonstrate behavior on an untested device.
