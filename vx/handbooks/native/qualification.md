# Vezham Native v1.0 qualification

## Internal approval

**On 1 January 2027 the Vezham Native maintainer approved Todos, Notes and offline CRM for internal stable use.** The maintainer accepted the limitations below for the [reviewed evidence](https://github.com/vezham-labs/vx-fe-exact/blob/a752ff9fa32ce20a15311225323133da9e9459ea/vx/handbooks/native/qualification.md). `vezham-native` owns acceptance and rollback for all three. Performance work remains deferred.

| Product     | Conditions for internal use and recovery                                                                                                                                                                                                                                          |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Todos       | Use test workspaces and the local issuer with the Go API. Preserve pending changes and their operation IDs. Verify one receipt per operation after replay.                                                                                                                        |
| Notes       | Choose **Save** before switching versions. The notebook preserves saved edits. Text still in the editor can be lost.                                                                                                                                                              |
| Offline CRM | Treat the current client as the first durable baseline. Stop editing before rollback and preserve the profile. The older client cannot read stored drafts and loses its own edits on exit. Restore the durable client and verify the saved note and draft before editing resumes. |

The [v1.0 acceptance record](./v1.0-internal.json) links the [RC.6 framework lock](./rc6-review.md) to the approved identities, source revisions and 24 recovery digests. The older native clients use earlier client inputs with **current host bindings**. This verifies client recovery on the tested hosts. It leaves historical host binaries and physical devices unverified.

The three [manifests](./registry.md#manifest-contract) stay on `internal`. Their `approved` and `rollback` fields require individual builds from a single commit per record. The archive pairs span multiple packaging commits. This decision authorizes internal use only. It grants no signing, TestFlight, store or production approval.

## Scope

| Product | Registered Apple and Android ID     | Verified behavior                                                                                                                                        |
| ------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Todos   | `app.vezham.todos.exact3.connected` | Sign-in, offline edits, workspace isolation, revocation and one receipt after service rollback and retry.                                                |
| Notes   | `app.vezham.notes.exact3`           | Saved notes across downgrade and upgrade, future schema protection, browser storage and native SQLite.                                                   |
| CRM     | `app.vezham.crm`                    | [Standalone drafts](./crm.md#offline-drafts), navigation, conflicts, viewer isolation, save, discard and recovery after returning to the durable client. |

The [connected CRM lab](./connected-crm.md) uses `app.vezham.crm.exact3.lab`. Its service rollback and session coverage belong to a separate experiment. They cannot prove recovery of the registered app. Reminders stays outside this group.

## Recovery on 1 January 2027

The reviewed product revision is [`a6f67b36`](https://github.com/vezham-labs/vx-fe-exact/commit/a6f67b364d416e152cba05bb4b59211af6aa61f5). The later handbook revision records the results. Recheck an implementation change against its own revision. The RC.6 lock and its original manifests stay unchanged.

### Browser rollback

Each Exact site was built twice. Each pair had an identical file manifest. The reviewer can extract the six static sites and replay the tests with a disposable Chromium profile. The checks passed on the extracted copies. All 34 checksums in the recovery kit matched before and after.

| Product | Earlier Exact client                                                                                     | Result after reverting and returning to the current client                                                                                                                                                                                                          |
| ------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Todos   | [`fbbe3428`](https://github.com/vezham-labs/vx-fe-exact/commit/fbbe3428c0c0b0819ad08b382ce7b969d2e13c41) | A lost response left one offline change pending. The older client retried the identical operation. Two attempts produced one Go change and the current client reopened an empty queue.                                                                              |
| Notes   | [`b4b17a26`](https://github.com/vezham-labs/vx-fe-exact/commit/b4b17a26d8a3fda28b0e9bf0555154224128d9dc) | The older client read a saved Tamil note and amended it. The current client recovered that second edit. Text typed without saving stayed outside the notebook. A separate check left a future schema untouched.                                                     |
| CRM     | [`277d5f36`](https://github.com/vezham-labs/vx-fe-exact/commit/277d5f36d5ff8593be9b85f4bc983fb23944b451) | The current client restored both a saved offline note and a newer unsaved draft. The older client could neither read the draft nor overwrite it. The tests also covered contact and viewer isolation, discarding one draft and reaching the limit without eviction. |

The [service rehearsal](./service-recovery.md) exercised the previous Go service, the candidate, a rollback and a second upgrade. The candidate rebuilt identically. A separate local issuer exercised account switching, expiry, revocation and workspace isolation. Connected CRM recovered a lost acknowledgment with one revision and one receipt. This test used the lab identity only.

### Build and access checks

[GitHub QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53068882868) passed. Locally all 12 product and target checks, 34 migration tests, 69 host tests, 218 release tests and seven launcher checks passed. The iOS and Android engine tests include four registered CRM scenarios per platform. [Independent web builds](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53068899798) matched. Chromium 158 and axe-core 4.14 checked 16 React states each for Todos and Notes and 24 for CRM. No state had a reported violation, incomplete check or horizontal overflow. Manual assistive technology testing remains open.

[GitHub Android](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53068895560) produced six reports from two independent runners. Each pair matched. Both CRM packages passed the no-permission check. Xcode Cloud build 16 supplied twelve distinct Mac and iOS compilations across two actions. All six product and platform pairs matched. The iOS comparison also matched every reported section, including 40 for Todos, 38 for Notes and 31 for CRM. The uncached `@vx:verify:stable-builds` run fetched the GitHub evidence again and matched both Apple receipts to the same revision.

| Product | macOS comparison digest                                            | iOS comparison digest                                              | Android comparison digest                                          |
| ------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Todos   | `314aa0cb1769f88049596c80ac79bd857fb3a451b0356f50a8990b870f40cc4c` | `e682fe24909ae65ebb8fb39bc24b67138984ee58d91024ac6c058b11bdcf5ca3` | `9ef2fcf7203a9fd2c2a94b827650f9b02d853a53a43c29a70d3ce47f4c0d869b` |
| Notes   | `f9947a7a36b76f0f56ede6fcf93c960ba5dd9881162ddd728fbda605f9345715` | `bddcbd81bf0156bc254825273eaac7e97cb40257f01091b7e8a256e6f0e4cd72` | `0258684fb85c62191721960d6fde731b1345fec2c54476539bfd4f6d8cab0498` |
| CRM     | `50e397ab3c49ccfa39327144fc9fb133c38fe474a67fa33fcaab32861e1f2562` | `11a70e496e4328e06d8567dc355c9c09c6ed7a7f827926a556a0a4f0569a342f` | `afdc5f4a6ce46497efddc769d0e5c5356cd5866cc15d742b4478e8c908a7e353` |

The grouped React comparison digest is `26a78e232e460f7137988e602ac9415631c533390b9864d9c5d792bc2da0991a`. The digests above identify comparison inputs and payloads. Use the downloaded files and their individual hashes for application recovery.

### Failures retained for review

- At `277d5f36` the registered CRM lost its offline save on reload. [The draft change](https://github.com/vezham-labs/vx-fe-exact/commit/03efe9def37e0573be3132bdb54b0a2c231a8a9c) limits the new grant to standalone settings. [QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53060537090) then flagged the historical test inputs. The fixture now verifies all seven source files before compilation.
- [The first Android build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53058045025) and [the follow-up](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53060554628) exposed network permissions in the stock CRM package. The [corrected worker](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53062096995) checks the pinned packaging scripts, removes both grants before linking and rejects any permission in the packaged CRM manifest.
- Both actions in Xcode Cloud build 13 rejected `VezhamCRM` because the symbol verifier only recognized two executable names. It now checks the registered executable for each product, including its UUID and debug sections. Builds 12 and 14 were canceled and supply no passing evidence.
- Xcode Cloud build 15 finished both actions on [`04a91a93`](https://github.com/vezham-labs/vx-fe-exact/commit/04a91a93454412b84a72be1a6f7d21cb80ad3dfd). The verifier rejected it because the Todos iOS executable and its UUID differed. The section comparison identified only `__TEXT,__stubs` and `__TEXT,__objc_stubs` in Todos. All Mac builds and the Notes and CRM iOS payloads matched. The combined worker now requests compact selector stubs for every unsigned iOS build. It checks the stride and the branch instruction in each stub and still compares the entire application. The local Swift fixture produced matching bytes and matching debug UUIDs for all three pairs.

### Earlier Mac checks

The downloads from builds 15 and 16 contained Connected Todos. We verified all five payload files, their modes, the application ID and the executable UUID against the original Apple reports for builds 15 and 16. Each separate local rehearsal used a disposable ad hoc copy and a saved development client. The test passed 166 steps across 30 launches per build, including interrupted SQLite migration, sign-out, a lost reply and replay by the original owner. Both unsigned originals remained unchanged. The older recovery client uses a lab identity. The [same-ID Mac rehearsal](#same-id-mac-rehearsal) below supplied the additional evidence for internal use.

Retained Mac clients from `fbbe3428` passed 166 Todos steps across 30 launches and 73 Notes steps across 12 launches. Those results apply to the original clients.

### Native recovery pairs

[The recovery workflow](./native-recovery.md) packages a current and earlier client under each registered ID. The pinned older views and adapters run against the current host bindings. This exercise covers a client rollback on the same platform. The independent build comparison above remains tied to `a6f67b36`.

The first Apple export failed in the Xcode build sandbox after compilation. Build 18 passed both actions on [`a0194f6c`](https://github.com/vezham-labs/vx-fe-exact/commit/a0194f6cf0eaffc5570fec17a7d2645b052785dc) after the project declared the archive paths. The first Android attempt stopped at the SDK signer check. The private retry on [`7a86727d`](https://github.com/vezham-labs/vx-fe-exact/commit/7a86727db72cfdc1e9d51620b1e72af26286f2e7) verified one temporary signing certificate across all six packages. These recovery revisions change the build tooling and keep the pilot sources unchanged.

The [Nx verification command](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53080575361) passed QA. All 18 retained files matched the provider receipts. The owner retains the original ZIPs on the restricted prerelease `native-recovery-a0194f6c` through the next verified replacement. All three downloads matched the originals byte for byte. Verify the archive and index separately before use.

| Private archive | ZIP SHA-256                                                        | Provider index SHA-256                                             |
| --------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `macos.zip`     | `23b6bc8be9db8ef6992f8f648062d33bc752d3bf176f92fda1b2b00419cd5099` | `c8a5f039e1720162415b214ae971375584f138cd3391a9938a98c46a4e15b731` |
| `ios.zip`       | `5f061b2954a3dd24b850ed3aca55d3408a9f03fafdab57cc24e4fdfaa6906a20` | `5edfc651ace5ace9da2c8199baf9587763c302bff4034b16987369e267a9a68b` |
| `android.zip`   | `3e4311f9844b4edc34e456a119feabec983a22365469c3ffaeb05fca7505c880` | `d6364b2f4a65847f4ad9451c1354b65b25ab38bc8008ace99417e4a9780b6a0a` |

### Same-ID Mac rehearsal

On macOS, 16 launches and 81 scripted steps passed across three separate profiles. Each pair shared one data location through current, previous and current again. Only disposable copies received a local ad hoc signature. Their executable UUIDs and app IDs matched the original build. The retained ZIPs stayed unchanged.

| Product | Launches | Steps | Observed behavior                                                                                                                                                                              |
| ------- | -------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Todos   | 6        | 26    | The earlier client read the queued task and added a second one. After a lost reply the restored client retried against a disposable Go service. Two unique operations produced two receipts.   |
| Notes   | 4        | 24    | The earlier client read the first note and saved another. Both titles and bodies returned in the current client. SQLite held two notes at revision 2.                                          |
| CRM     | 6        | 31    | The saved note and pending text survived the earlier in-memory client. Its temporary edit disappeared. Discarding the draft persisted across a further restart and left the saved note intact. |

### Mobile recovery on 1 January 2027

The lab Mac ran one dedicated target at a time. All three apps completed current → previous → current under the same ID on each target. We verified each installed payload against the private kit, preserved each profile through replacement and disposed of it after testing. The apps used synthetic data and a local Go service where applicable.

| Lab target                        | Platform      | Launches | Checks | Result                                                                                                                                     |
| --------------------------------- | ------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Android emulator                  | API 36, arm64 | 9        | 9      | In-place APK replacement preserved both queued tasks, both notes and the saved CRM note and draft. Both CRM APKs requested no permissions. |
| iPhone 17 Pro                     | iOS 26.3      | 9        | 10     | Three round trips and draft discard passed.                                                                                                |
| iPhone 17 Pro, additional CRM run | iOS 26.3      | 4        | 5      | Closing and reopening after discard preserved the saved note and removed the pending draft.                                                |
| iPad Pro 11-inch M5               | iPadOS 26.3   | 10       | 11     | Three round trips and the additional CRM restart passed.                                                                                   |
| iPhone Duo                        | iOS 27.3      | 10       | 14     | Three round trips, the fold sequence and the additional CRM restart passed.                                                                |

On Duo, one returning CRM process retained the saved note and unsent draft at 0° → 130° → 180° → 0°. The observed window widths were 466 → 951 → 951 → 466 points. A separate process verified the result of discarding the draft.

The Android harness initially sent a mismatched HTTP host to the local account broker. We reproduced a 403 with mismatched ports and a 200 with matching ports. Keep the broker and emulator reverse mapping on loopback port `48786`. On iPhone, one workspace heading check and an early saved-note observation failed. The repeat used the existing workspace-ready indication, waited for the save action to finish and checked the synthetic values in preferences across replacement. A discard can update the screen before preferences reach disk. Check the closed store and relaunch. The app archives stayed unchanged through these retries.

The private `native-recovery-a0194f6c` prerelease includes `recovery-evidence.zip` with SHA-256 `7e62f3c19f43ee72b34667dff0b9b6e89e78a35f0c4908b4aacdcb1f95c8ea92`. The reports cover 42 mobile launches and 49 checks plus the Mac rehearsal. They contain no app databases or signing keys. We downloaded the evidence and compared it byte for byte. Review the records together with the original provider receipts and the [recovery procedure](./native-recovery.md).

### Retained evidence

Use the restricted GitHub prerelease `qualification-a6f67b36` in the team’s private build repository. Its tag belongs to the archive repository. The source revision is `a6f67b364d416e152cba05bb4b59211af6aa61f5` in the frontend. The owner, `vezham-native`, retains both ZIPs through the next verified replacement. Keep the original provider logs private. The comparison ZIP contains filtered records, recovery evidence and replay scripts. The other ZIP holds the six browser sites with synthetic test inputs. Both ZIPs were downloaded again, verified by SHA-256 and replayed.

| Archive or record                                  | SHA-256                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| `vezham-native-web-restore-a6f67b36.zip`           | `305914b15315a673a7d31df7f603125a065c5cddc035d0d0314a1ecd5791d01d` |
| `vezham-native-qualification-a6f67b36.zip`         | `2c2e6e58757d89457ac1d7947ec4360d05d5fe15b16944ba8c75658a13d1b2fc` |
| `comparison.json` inside the qualification archive | `aedb37073e7b0e8ed098b545cf92dd68623f5b7fb04b859cd0a1118d5c9ce895` |

Verify the downloaded ZIPs before extracting. On a new Mac, use a fresh private directory for each archive. Check each extracted `SHA256SUMS` and review the replay instructions in the qualification archive. Use Node 24, the pinned frontend checkout and a rebuilt [Go test service](./service-recovery.md). The replay checks build records offline. The browser exercise runs on loopback. It starts the Go service with a disposable database.

## Evidence rules

Run GitHub QA, the web comparison and the Android comparison for the same clean `timeline` revision. In Xcode Cloud use the manual **Exact 3 unsigned Mac and iOS comparison** with `VX_REVIEWED_COMMIT` set to that revision and `VX_XCODE_INCLUDE_IOS=1`. Retain the two original post-build logs privately. Check every input, payload and UUID. The three-product Apple check requires twelve distinct compilation IDs across two independent actions. The Android check requires six builds. The web digest covers a group of three React sites.

Use the [RC.6 provider variables](./rc6.md#freeze-and-compare) for this revision and an unused private directory. Run the following target from a clean checkout.

```sh
pnpm nx run @vx:verify:stable-builds --skipNxCache
```

The target requires Xcode Cloud and all three native products. Use the old RC target only for historical evidence. Keep failed comparisons alongside accepted ones. A grouped React digest cannot supply an individual Exact web artifact. The unsigned build reports cannot supply an installable rollback copy.

## Limits of the decision

The maintainer accepted the [tested matrix](./compatibility.md#product-checks-and-recovery). Mobile evidence covers the named simulators and emulator. Hands-on VoiceOver and TalkBack checks, older OS versions, a deployed identity tenant and physical-device testing remain open. Review privacy, localization and accessibility before expanding access. Keep performance work deferred until a separate review.

Retrieve the [private recovery kits](./native-recovery.md) and use disposable profiles. Keep the current and earlier clients through the next verified replacement. Changing IDs or erasing the app’s data invalidates an upgrade test. Reopen review for any changed client, host or artifact.

## Rollout decision

For any later rollout beyond these three internal clients, apply the following checks.

1. The owner retrieves both versions of each [artifact](./registry.md#manifest-contract), verifies identity and SHA-256 against the original provider, and restores them with a pending edit in a disposable profile. Keep the kit, simulator model, OS and test revision together. Keep credentials, private reports and app data out of Git.
2. The maintainer reviews recovery, capability changes, the [compatibility matrix](./compatibility.md) and accessibility exceptions per product. Record the evidence location, retention period, decision and reviewer. Hold any product with unresolved evidence.
3. During canary and beta, `vezham-native` checks startup, pending edits, duplicate receipts and access after revocation. Stop expansion immediately on a crash, lost edit, duplicate write, unexpected capability or cross-workspace exposure. Preserve local data and the failed build. Follow the [product recovery conditions](#internal-approval), then verify data and isolation before resuming.

Production credentials, physical-device distribution and public release require separate decisions.
