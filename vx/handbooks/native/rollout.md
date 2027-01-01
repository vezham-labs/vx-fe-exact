# Vezham Native rollout

Follow [RC.1 through internal 1.0](./stable.md) for current decisions, [release evidence](./v1-builds.md) for the previous candidate and [compatibility](./compatibility.md) for runtime pins. The measurement and recovery notes below are dated evidence. Recheck changed code before promoting a new revision.

The [RC.6 framework lock](./rc6-review.md) covers internal engineering only. Performance work remains deferred. The measurements and budgets below apply to later rollout decisions.

## Exact 3 migration

Use the [current commands](./exact/defaults.md), [engine setup](./exact/migration.md) and [generator](./exact/generator.md). Retired build and simulator procedures are available only in the historical reference.

## Implementation phases

### 10. Release and roll back the first cohort

On 31 December 2026 the [Go upgrade and rollback](./service-recovery.md) passed with two identical local builds at `bfcccf6`. The earlier service requires its own grants file. The [CRM replay test](./connected-crm.md#lost-acknowledgement-with-another-editor) at `fbbe3428` covered a lost acknowledgement followed by another editor's update on web and macOS.

A second [CRM verification](./connected-crm.md#contract-and-retry-verification) used Go `04cbfb0`. The recovery check now requires both reviewed schemas. Web and macOS passed with the shared generated types. The [CRM mobile rerun](./connected-crm.md#connected-mobile-rerun) passed on the same Go revision using short-lived grants.

For v1.0, build twice from the same reviewed commit and pinned toolchains.
Compare normalized manifests, dependencies and unsigned payloads.
[Internal product qualification](./qualification.md) defers performance.
Keep cold start, scrolling, editor input latency, peak memory and offline
catch-up budgets for the later performance review.
Rehearse a rollback to a known-good build with an upgraded local database
and an unsent edit. Verify the edit survives and cannot sync twice.
Hold the first cohort until the owner has accepted the evidence, the
compatibility matrix and the restore procedure.

Keep the [pilot compatibility matrix](./compatibility.md) current for Native Go,
Vezham Native SDK, Exact, the CLI, renderer, UI packages and Apple and Android
toolchains. Publish it with the approved builds. Inventory
each product's owner, app IDs, native capabilities, required runtime, preview
method, last verified build and rollback version. Start with Todos and the pilot,
then onboard groups with similar capabilities. Leave specialized products on
dedicated central builds where needed. Use the [release handbook](../release.md)
for `canary`, `beta` and `stable` channels.

For each new product, map `apps/<product>-native` to its own
`packages/vx/products/<product>` and include both in the Nx input graph.
Review its permissions and runtime requirements before enabling previews.
Run affected product suites on source changes. For a shared host upgrade,
run the switching suite and each compatible product's smoke test. Keep products
that need new entitlements or independent storage on dedicated central builds.

Before admitting a cohort, run the simulator matrix against the shared
host and each product's smoke tests against its pinned runtime. Record
the maximum supported SDK version and rollback build for each product.

**Expand when** the current group meets the agreed preview and build budgets,
passes its release checks and has rehearsed rollback. On regression, pause
promotion, restore the last compatible package and renderer set, and verify it
against the current service. Keep previous API versions usable while installed
clients migrate.

### Local pilot checks on 31 December 2026

At `fbbe3428`, two [web builds](./web-release.md#local-check-on-31-december-2026)
matched after timestamp normalization. Two [unsigned Mac builds](./exact/mac-release.md#repeated-local-builds-on-31-december-2026)
per pilot matched and passed 478 recovery steps across 84 launches.
The same Mac ran the measurements below after compilation, using
[Go `bfcccf6`](./service-recovery.md). The medians describe this machine
with synthetic data.

| App   | Mac first edit | React editor ready | Exact 3 web editor ready |
| ----- | -------------: | -----------------: | -----------------------: |
| Todos |       238.9 ms |         1,376.2 ms |                 989.6 ms |
| Notes |       274.7 ms |         1,400.1 ms |                 969.7 ms |

The [24 Mac probes](./exact/measure-mac-start.md#optimized-startup-on-28-december-2026)
check the first value in an edited control. The [16 web launches](./exact/measure-web-start.md)
time from launching a fresh Chrome process until the field is editable.
The endpoints differ. Compare each series with its own baseline.

All three [1,000-task runs](./exact/measure-web-list.md) recovered an offline
edit after losing its acknowledgement. Initial sync took 846 ms and catch-up
took 2,097 ms. Median input p95 was 28.3 ms and scroll p95 was 33.5 ms.
The private report index is
`dist/release/fbbe3428c0c0b0819ad08b382ce7b969d2e13c41/workspace-review/summary.json`.
Independent CI builds, an approved sign-in tenant and product-owner
budgets remain open.

### Local checks with Go `04cbfb0`

On 31 December 2026 the clean checkout at `2d87412b` used the verified
[Go candidate](./service-recovery.md#local-evidence-on-31-december-2026)
and the two [retained Mac apps](./exact/mac-release.md#recovery-with-go-04cbfb0)
from `fbbe3428`. The 42 recovery launches passed 239 steps. The Mac runs
used temporary copies of those apps. The current React builds matched
both earlier normalized web digests. All 56 production page scans passed
with zero violations, incomplete rules or horizontal overflow.

The Exact 3 browser tests passed 15 Todos and five Notes checks, including
interrupted SQLite migration, account isolation, rollback, re-upgrade and
preserving competing notebook drafts. The measurements below use the
same Go executable for Todos. Notes keeps a local notebook.

| App   | Mac first verified edit | React editor ready | Exact 3 web editor ready |
| ----- | ----------------------: | -----------------: | -----------------------: |
| Todos |                250.3 ms |         1,464.1 ms |                 909.8 ms |
| Notes |                279.2 ms |         1,350.6 ms |                 846.8 ms |

The [24 Mac launches](./exact/measure-mac-start.md#local-results-with-go-04cbfb0)
and [16 browser launches](./exact/measure-web-start.md#measure-the-first-web-visit)
give four observations per client and checkpoint. Each browser editor
also accepted 20 edits. The Mac times include the first edit. The web
times end when the editor becomes usable.

Three [1,000-task runs](./exact/measure-web-list.md) each recovered a
dropped acknowledgement and verified exactly one receipt per edit.
Median initial sync took 903 ms and catch-up took 2,100 ms. Median typing
p95 was 29.3 ms and scrolling p95 was 33.5 ms. The median of the largest
Chrome memory samples was 1,091 MiB across the process tree, which can
count shared pages more than once.

The private report index is
`dist/release/2d87412beea098f47a9db5ffbd4995eb497e1bdb/current-service/summary.json`.
Its SHA-256 is `3934ee9abf01d2af9d3031f7c107f1b33f77df7d796b9ba56e402696e8a06ced`.
Independent builds, a real tenant, signed rollback and owner-approved
performance budgets remain open. Keep the first cohort on hold.

The [CRM follow-up](./connected-crm.md#local-verification-on-31-december-2026)
covers browser recovery, workspace changes during sign-in, the local
audit and the refreshed simulator kit.

### Three web products and signed-in recovery

At `fac21032` two [local web builds](./web-release.md#three-product-web-comparison)
on the same Mac matched across all 190 files after route timestamp
normalization. The verifier checked 56 browser states for each build.
At `f16bdd70` the [CRM browser rehearsal](./service-recovery.md#recover-a-signed-in-crm-draft)
preserved one private draft through two Go downgrades and a lost reply.
At `1c38b305` the [Mac rehearsal](./service-recovery.md#recover-a-draft-in-the-mac-app)
also passed both downgrades, account isolation, revocation and retry.
The launcher supplied a local issuer token. Platform sign-in remains open.

Keep the three-product comparison separate from the older two-product
hosted results. Independent builds of this revision remain open.

The [connected CRM mobile rerun](./connected-crm.md#connected-mobile-rerun)
passed all 16 checks on iPhone, iPad, Duo and Android against Go
`04cbfb0`. Mobile covered draft recovery, a competing edit, sync and
reader access. Web and macOS also exercised a lost acknowledgement.

### Exact 3 performance evidence

At `918fe437`, [16 fresh browser sessions](./exact/measure-web-start.md#first-visits-after-the-workspace-access-change)
covered React and Exact 3. Both React sites matched their hosted builds.
Separate [optimized startup checks](./exact/measure-mac-start.md#measure-an-archived-app-with-a-newer-go-service)
at `ed161a21` covered 48 Mac launches with Go `1e56b85`. The same
archives and service produced different timings under variable load.
Use representative machines and agree on budgets before rollout.

On 28 December 2026 [six local runs](./exact/measure-todos.md) covered
connected Todos before and after virtualizing the list. Both clients
recovered 101 queued edits without duplicate writes and displayed all
1,000 tasks across the scroll range. On Mac, median time to fetch and
display another 899 tasks fell from 4,594 to 326 ms. The p95 for large
scroll commands increased on the development build.

At `6dfc7a9` [three optimized runs](./exact/measure-todos.md#optimized-results-on-28-december-2026)
recovered all 101 edits and reached 1,000 tasks on web and Mac. The Mac
script reached the last task with 880-point scrolls. A separate check
of that app passed 163 recovery steps across 29 launches. These timings
cover host dispatch on Mac. Trace ordinary scrolling through display
and agree on budgets before approving a cohort.

After enabling [snapshot checks](./exact/measure-todos.md#after-enabling-snapshot-checks),
the median nine-page pull measured 152 ms on web and 956 ms on Mac.
Both hosts passed the same three recovery samples.

On 28 December 2026 [Notes measurements](./exact/measure-notes.md)
at `0dc8543` covered three 1,000-note runs each in Chromium and on the
optimized Mac client. Both hosts retained every note after saving and
reopening. Mac timings cover host dispatch.

At `d3696918` the [first web visit](./exact/measure-web-start.md) check
opened 16 new Chrome processes across Todos and Notes. Each client
accepted typing in a fresh profile.

On 29 December 2026 the [React Todos editor](./exact/measure-web-list.md)
recovered the offline edit exactly once in all 12 runs with 1,000 tasks.
In alternating runs the median typing p95 fell from 359.9 to 32.2 ms
with the revised editor. The first batch's slower sync did not
repeat. Both the anonymous and signed-in rollback checks passed.

On 29 December 2026 the [React Notes search comparison](./notes.md#search-with-a-full-notebook-on-29-december-2026)
at `99bf1d71` reduced median search p95 from 133.85 to 21.15 ms for
a query matching all 1,000 notes. All eight comparison runs reopened
the saved notebook without losing an item or repeating the write.
Both hosted web samples matched the local production files. The
[Mac archive probes](./exact/measure-mac-start.md#repeat-at-the-notes-search-revision)
used the same public revision to verify the earlier optimized apps.

At `e8397d25` the [first Mac edit](./exact/measure-mac-start.md) check
verified 160 text updates across eight fresh development processes.
Median time from launch to the first confirmed edit was
328 ms for Todos and 402 ms for Notes.
The [optimized Mac probes](./exact/measure-mac-start.md#optimized-startup-on-28-december-2026)
also passed two sets of 24 launches using the archived release builds.
First-edit medians varied between runs. Measure physical input through
display and mobile performance before agreeing on release limits.

#### Large lists with the current Go fixture on 30 December 2026

At `0d3f6573` the Exact web clients and two retained Mac apps from
`cdaa956d` completed three 1,000-item samples each on one development
Mac. The [Todos run](./exact/measure-todos.md#optimized-results-on-28-december-2026)
used the Go binary from the [compatibility check](./exact/measure-mac-start.md#measure-an-archived-app-with-a-newer-go-service).
Each round recovered 68 browser writes and 33 Mac writes once, then both
clients loaded nine pages to reach 1,000 tasks. Both [Notes clients](./exact/measure-notes.md#workload-and-correctness)
saved, reopened and checked the full notebook. The archive digests and
recovery receipts matched before and after measurement.

| Measurement                                       |   Median |
| ------------------------------------------------- | -------: |
| Todos browser replay of 68 writes                 |   859 ms |
| Todos Mac replay of 33 writes across two launches | 2,310 ms |
| Todos browser fetch of nine pages                 |   208 ms |
| Todos Mac fetch of nine pages including launch    | 2,056 ms |
| Notes browser readiness                           | 220.1 ms |
| Notes Mac first frame                             | 542.3 ms |

The Mac nine-page fetch ranged from 1,000 to 3,081 ms. Repeat on an
idle host before attributing that variation to the service or setting a
budget. These measurements reuse the original Mac binaries. They cannot
supply another compilation or evidence of physical input latency.

Retain `dist/release/0d3f6573e6ab32bfdbbf96fff14ad606abde8479/large-pilots`
privately. Verify `SHA256SUMS` there with `shasum -a 256 -c SHA256SUMS`.
The SHA-256 of `summary.json` is
`aa5e1a19fea81b62a5e296b253e0b9f8919d81da406c49e9fe7c844b678f7172`.

#### Full list recovery on 31 December 2026

Harness `9eae2386` ran the [Todos retry test](./exact/measure-todos.md#retry-the-last-task-on-a-full-list)
and [Notes workload](./exact/measure-notes.md#reuse-an-existing-mac-archive)
three times each with Chromium and the retained `fbbe3428` Mac apps.
The original unsigned files matched after the runs. Todos used Go
`04cbfb0`. Notes kept a separate local notebook.

Each Todos run recovered 101 queued edits and then reached 1,000 tasks
on both clients. After the last task was marked complete, Go saved the
change but the Mac received a 503. The browser saw the completed task
before the Mac retried and deleted it. Both clients finished with 999
tasks left at revision 1,002. Three requests produced two changes and
two receipts, including after one more restart and sync. Both Notes
clients reopened all 1,000 notes with only the intended edit.

| Median across three runs |          Exact 3 web |          Optimized Mac |
| ------------------------ | -------------------: | ---------------------: |
| Todos offline replay     | 613 ms for 68 writes | 1,565 ms for 33 writes |
| Todos nine-page pull     |               147 ms |                 987 ms |
| Todos input p95          |              28.2 ms |               0.026 ms |
| Notes input p95          |              28.3 ms |               0.012 ms |
| Todos memory             |            761.9 MiB |               82.1 MiB |
| Notes memory             |            771.2 MiB |              107.1 MiB |

Mac replay includes two launches. Web input waits for two animation
frames. Mac input measures host dispatch. Browser memory sums sampled
processes and can count shared pages twice. Mac memory is the largest
process high-water mark in the sample. Compare each metric with the
same workload on the same platform. Physical input latency, independent
hosts and owner-approved budgets remain open.

The private reports are in
`dist/release/9eae2386ae9b8f44afa1ab407eaa3da2f586a7b8/large-pilots/`.
Run `shasum -a 256 -c SHA256SUMS` there and compare `summary.json`
against `cd6f113a3c563240bac6d1b62f316d3f5dd167624a2d90e1bdd5e856023c739a`.

### Notes simulator preparation

On 28 December 2026 the [standalone mobile checks](./exact/mobile-lab.md#hosted-recovery-totals)
passed on all four targets. The [42 additional simulator launches](./exact/measure-ios-start.md)
measured time to the first display-link target and sampled RSS for
both products. The two completed Duo Notes series started in 1,657 ms
and 3,096 ms. The earlier 7,955 ms observation remains an outlier.
The [Android timing runs](./exact/measure-android-start.md) used these
same hosted Android kits for 12 cold starts and verified each local store
after closing the app. Keep all 54 timing launches separate from the
44 mobile recovery launches and the two fold checks. Use an idle host
and trace input through presentation before setting budgets.

On 29 December 2026 [mobile draft checks](./exact/mobile-drafts.md) passed
three times per product on iPhone 17 Pro, iPad Pro, the dedicated Duo and
Android 16. All 24 launches retained the unsaved text while open and left
SQLite unchanged after close. Six separate iPhone launches verified the
portable lab collector. XCTest and ADB measure different automation intervals.
Keep key-to-display latency, scrolling, peak memory and budget approval open.

The [closed-copy check](./exact/mobile-lab.md#rehearse-notes-with-closed-sqlite-copies)
passed 30 steps across five AppKit launches on the development client.
The same five checkpoints passed on the JVM and in Swift on macOS.
Both Apple providers linked for arm64 iOS Simulator at `b2af5cf2`.
Use the [iOS Simulator session](./exact/mobile-lab.md#verify-the-installed-notes-app-on-ios-simulator)
and repeat the checkpoints with each standalone mobile build.
Record the UI checks, OS and build digest separately for each target.

### Optimized Mac rollback

On 29 December 2026, the original Todos and Notes replays repeated 239
steps across 42 launches. A [separate compatibility test](./exact/mac-release.md#test-the-archived-client-against-a-newer-go-service)
at `467efd15` verified the archived Todos app with Go `1e56b85`.
All 166 steps matched. Both checks used one Mac and local accounts.

On 28 December 2026 [two clean optimized Todos builds](./exact/mac-release.md#two-clean-builds-with-rollback)
at `03081bc` matched all five unsigned app files, including the arm64
executable. Both temporary ad hoc copies passed 133 steps across 22
launches on this Mac. Use the [release recovery target](./exact/mac-release.md#rehearse-a-todos-release-rollback)
to repeat the checks. Independent builds and distribution approval remain open.

The [two clean Notes builds](./exact/mac-release.md#two-clean-notes-builds)
at `ba7ef17` matched on the same Mac. Each passed 73 steps across
12 launches, including rollback of an interrupted schema upgrade.
Use the [Notes recovery target](./exact/mac-release.md#rehearse-a-notes-release-rollback)
to repeat it. Keep local evidence separate from the independent runners.

On 28 December 2026 the [local replay target](./exact/mac-release.md#replay-a-local-rollback-without-compiling)
at `a04b7b5b` passed the full Todos rollback with the `106f0d33` app.
The [browser transfer tests](./exact/connected-todos.md#check-a-browser-transfer)
also verified that a failed import leaves both workspaces untouched.
The [current Notes web checks](./exact/notes.md#current-header-check)
passed. The archived Mac app failed the source check before launch,
and a fresh compilation stopped for disk space. The current development
app passed all 73 steps at `9447766a`. The new optimized Notes build
at `69a18011` then passed all 73 steps. [Replays on the published revision](./exact/mac-release.md#current-notes-header-and-both-optimized-mac-replays)
passed 239 steps across 42 launches on one Mac.

The [protected Notes workflow](./exact/mac-release.md#compare-two-builds-and-test-recovery-on-the-first)
pairs an optimized recovery run and a second independent build of the
same revision. The local check exercised the archived optimized app.
Require a matching pair of hosted reports for the current revision
before accepting the hosted Notes rollback.

### iOS device build comparison

Use the [combined Xcode Cloud comparison](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
for unsigned Mac and iOS builds within the included team hours.
Follow the [Apple build policy](./stable.md#build-providers). Retain [Intel results](./exact/ios-archive.md) with their original revisions.
Keep simulator observations, signed-app access and rollback separate.

At `d49f2264` the [two-app comparison](./exact/ios-archive.md#verified-todos-and-notes-comparison-on-30-december-2026)
passed on two independent Intel Macs. Both standalone apps matched on
all ten files, file modes, executable UUID and toolchain. The verifier
confirmed both worker logs and the offline replay matched each digest.
A later [failed release summary](./hosted-builds.md#when-a-release-check-fails-on-the-same-commit)
blocked fresh verification. The diagnostic at `c24ca00e` matched the
earlier reports. The older result below covers Connected Todos only.

At `918fe437` the [unsigned iOS comparison](./exact/ios-archive.md#verified-ios-comparison-on-30-december-2026)
passed in one attempt. Two different Intel runners produced identical
arm64 Connected Todos app files. The local verifier matched the reports
to both jobs, the comparison and a clean export of the inputs. Keep
`ios-first.json`, `ios-second.json` and `verification.json` together.

### Android build comparison

The [Android release comparison](./exact/android-compare.md#verified-comparison-on-29-december-2026)
at `ca16eb36` and the [repeat at `918fe437`](./hosted-builds.md#workspace-access-revision)
matched all 11 APK members per product on independent GitHub runners.
Those builds included the Todos loopback provider. Keep the four reports
with their workflow, revision and attempt for historical review.

At `e0572a4d` the [standalone Android preflight](./exact/android-compare.md#local-checks-on-30-december-2026)
matched the inputs twice for Todos and Notes. Both the JVM recovery test
and the release suite passed. Require a new hosted pair for the account
host, then verify the system browser and Keystore with an approved tenant.
The emulator kits still exercise recovery with a separate build profile.

### Offline web pilot checks

Use the [home restart check](./web-release.md#reopen-the-home-screen-offline)
before distributing either Windows or Linux PWA. The local Chromium test
exercises offline edits and recovery from a rejected update. Keep hosted
installation and restore checks separate from this local result. Use
different retained Todos clients for the IndexedDB version 1 upgrade
and for [signed-in recovery](./connected-todos.md#rehearse-a-browser-account-rollback).
A client that already creates version 2 cannot prove the migration.

### Web build comparison

The [keyboard fixes](./web-release.md#keyboard-fixes-on-29-december-2026)
at `e236744b` passed 49 browser cases and repeat builds on independent
workers. The restored Todos client replayed its pending operation once.
Use the [Notes comparison](./notes.md#compare-two-notes-web-builds)
to check 1,000-note performance and restore compatibility.

Type-check before packaging. The React preset can copy existing Vite
output into the deployment directory. Keep declarations in `out-tsc/app`
and Vite assets under `.nitro/vite/public`. QA and the pre-version build
use `pnpm nx run @vx:@vx-ci/build` to set production mode and run
`node vx/tools/native-kit/web-payload.mjs` after compilation. This checks each tracked
app that declares a `.output` build, rejects TypeScript declaration files,
declaration maps, compiler metadata, development code and links, and requires a nonempty
prerendered shell. It checks the compiled JavaScript identity against
each project's `core.id` in `vx.app.yaml` and prints raw and normalized
SHA-256 manifest digests.

Use `node vx/tools/release/pilot-sample.mjs web` after building all
three pilots. It pins the expected IDs to `vezham-crm`, `vezham-notes`
and `vezham-todos`. Keep `V_APP_ID` out of the Playwright project's `.env`. A nested preview inherits it and would package the test
project ID. The validator rejects a missing, mismatched or mixed ID. If the
bundler changes the format of this field, inspect its new representation
before updating the check.

On 28 December 2026 one Notes build contained `vezham-todos`. The pilot
check caught it. The exact cause remains unknown. Workspace QA now
rejects that case too. A clean production rebuild passed both checks.
All 79 release tests passed, including a two-project regression case.

On 23 December 2026 the check rejected an actual `notes-e2e` bundle.
After the fix, 14 Notes and 20 Todos browser cases passed. Both previews
matched the independent production-mode builds after normalizing route
times. The digests began with `8ef3d0313139` for Notes (46 files) and
`87c059033d23` for Todos (50 files). All 33 release tests passed.

On 26 December 2026 the Todos production build at `6d4b368` and a
fresh source export of that revision produced the same normalized digest
(`94bd0cae95a9`, 50 files). Both builds used the same Mac and installed
dependencies. The 11 web payload and pilot comparison tests passed.
The later hosted comparison used separate GitHub runners.

For release evidence, follow the [fresh checkout procedure](./web-release.md#rehearse-on-one-mac).
At `d5ae5114` both local builds matched the 96 normalized files from the
previous browser tests. On 28 December 2026 [two independent hosted builds](./web-release.md#verified-hosted-comparison-on-28-december-2026)
matched all 96 normalized files at `50372792`. Both downloaded report
hashes matched the job log.

At `7f248361` the [29 December comparison](./web-release.md#verified-hosted-comparison-on-29-december-2026)
matched both web products on separate GitHub runners. The normalized
Todos files matched the local build used for the editor measurements
and recovery checks.

For a quick comparison, run the following from the clean frontend root
with pinned tools and dependencies. Keep the two sets of assets and
`sample.json` files outside the project tree. These samples come from
one checkout. Use [the release procedure](./web-release.md#rehearse-on-one-mac)
for separate clean installs and build reports.

```sh
set -eu
umask 077
evidence=$(mktemp -d)
pnpm nx run-many -t typecheck -p crm,notes,todos --skipNxCache --parallel=1
export NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1
for run in first second
do
  pnpm nx run-many -t build -p crm,notes,todos --skipNxCache --parallel=1
  mkdir "$evidence/$run"
  node vx/tools/release/pilot-sample.mjs web > "$evidence/$run/sample.json"
  for app in crm notes todos
  do
    cp -R "apps/$app/.output/public" "$evidence/$run/$app"
  done
done
for app in crm notes todos
do
  node vx/tools/native-kit/web-payload.mjs "$evidence/first/$app" "$evidence/second/$app"
done
echo "Pilot samples saved under $evidence"
```

Only the millisecond update time in prerendered TanStack route matches
is normalized in memory. Any changed script, filename or other HTML content
fails the comparison. On a mismatch compare the files and investigate the
build inputs before promotion. Retain the raw digests. A same-machine repeat
is preliminary evidence. Run the release check in two clean environments
using the same reviewed revision, lockfile and toolchain, then compare
native artifacts separately.

### Repeat builds after the queue fix

On 28 December 2026 two checkouts at `106f0d33` passed uncached
type checks and production web builds for Todos and Notes. The fresh
checkout used an offline frozen install with scripts disabled. Both
builds used the same prepared HeroUI Pro React files. The second
checkout matched all 538 package file hashes on the original Mac.

The combined normalized digest was
`6933fc7c125951ebb4fd5cd5dd59b5422c58bdf31c6523c903ab788c9d1e7fa1`.
The [web sampler](../../../vx/tools/release/pilot-sample.mjs) matched
the manifests and both lockfiles. The raw builds differed. Each pair
of normalized payloads matched.

| Product | Files | Normalized SHA-256                                                 |
| ------- | ----: | ------------------------------------------------------------------ |
| Todos   |    50 | `564e07810fd500f016d61b680d38996e2936ff44b24c8773c34d3cc8968c4da1` |
| Notes   |    46 | `77174a6e276bf0819ef8a9021126a35a291a73e49bb6f364d98679f73f4c34ae` |

The [signed-in PWA rollback](./connected-todos.md#rehearse-a-browser-account-rollback)
used `4ee77cd` as the previous release. The test verified which service worker
and route were running during each switch. An offline edit stayed private.
The restored client retried its original operation ID after a lost response.
Upgrading again sent no duplicate. The ignored reports are `first.json`,
`second.json` and `restore.json` under `dist/release/<full-commit>/web/`.

At `837e4f68` React kept unsaved text available to copy after a
storage failure. Both checkouts passed the same uncached type checks
and web builds again. The temporary checkout reused a frozen install
after both lockfiles matched. All 538 prepared dependency files matched.
Notes kept its normalized digest. The new Todos digest was
`2c25270490023e581bcca1d76ddc6b661257f76b69ecc4329d9ccf6e22a96157`.
The signed-in browser rollback passed all three checks against the
same `4ee77cd` release. The workspace audit reported zero errors and
zero warnings.

The [optimized Mac integrity check](./exact/mac-release.md#todos-queue-integrity)
covers SQLite and the browser handoff. Before release, verify the builds on independent
GitHub runners with fresh authenticated installs, test the supported
mobile hosts and obtain release approval.

### Paired web and Mac verification

On 28 December 2026 two checkouts of `5930ca1` passed uncached
type checks and production builds of Todos and Notes. Both used Node
24.20.0 and pnpm 12.14.0. The second checkout used a frozen offline
install with scripts disabled. The private package's install step
normally downloads its CSS. For this rehearsal the second checkout
used the locally installed HeroUI Pro React 1.0.0-beta.11 files. All
538 package file hashes matched. This verifies reuse of one prepared
dependency on the same Mac. The independent [hosted comparison](./web-release.md#verified-hosted-comparison-on-28-december-2026)
later passed with fresh dependency installs.

The [web sampler](../../../vx/tools/release/pilot-sample.mjs) checked
app identities, manifests, workspace and installed lockfiles. Only
prerender timestamps differed. Both reports produced the same combined
digest, `0c1d2aacb222368df101fa00279047a09e58fad43ff5ead972ba93b65a84e93b`.

| Product | Files | Digest     | SHA-256                                                            |
| ------- | ----: | ---------- | ------------------------------------------------------------------ |
| Todos   |    50 | First raw  | `de6460be726d3c8839f7a8c2d7024f582ae54e5862fed18634418807ce7b1d59` |
| Todos   |    50 | Second raw | `c841da9169cf45307a5b79baaf2199cbd5d688e0bd143af26f575b598769ba76` |
| Todos   |    50 | Normalized | `05e7dee73be2427ba2133f85c85ea54aa119eff367fb2d73460832225c8b283f` |
| Notes   |    46 | First raw  | `1ea998bc5010c74526c6147d4844114acb4d3919d4e8a689fc8da3210cfd8151` |
| Notes   |    46 | Second raw | `1e17c86f0efbf4cfeba3e36a58b147f8afc79b86d9b0e3d9df13a81efd3e4cfd` |
| Notes   |    46 | Normalized | `77174a6e276bf0819ef8a9021126a35a291a73e49bb6f364d98679f73f4c34ae` |

The [Todos workspace rollback](./connected-todos.md#rehearse-a-browser-account-rollback)
and [Notes browser rollback](./notes.md#rehearse-notes-recovery)
used `4ee77cd` as the previous web build. The eight checks
passed. Todos kept a private queue through offline reload and account
switches, replayed its original operation once and sent no duplicate
after upgrading again. Notes kept the offline edit and pin through the
same sequence and left a future schema untouched. The ignored reports
are `first.json`, `second.json` and `restore.json` under
`dist/release/<full-commit>/web/` on the original Mac.

The [two optimized Todos builds](./exact/mac-release.md#repeatable-todos-rollback)
used this same frontend commit. Both passed SQLite rollback. Keep these
results separate from independent runner and standalone mobile evidence.

### Local web release rehearsal

On 19 December 2026 two separate archives of `9ce7d8b` on one Mac passed
uncached typechecks and builds with Node 24.20.0, pnpm 12.14.0 and a frozen
offline install. Use the project's approved install scripts so HeroUI Pro
can prepare its CSS. Both installs produced matching workspace and installed
dependency lockfiles. Only prerender timestamps differed in the public files.

| App   | Files | Digest     | SHA-256                                                            |
| ----- | ----: | ---------- | ------------------------------------------------------------------ |
| Notes |    46 | First raw  | `632cd21c94c195cdfcd87acd93bd6ef6015c91ad2b848bbfcacdab7265b76c20` |
| Notes |    46 | Second raw | `5515ffb9aad7226f7b192e765ad29b8839a63691b91aa2cfc7f3ac5a743ba18b` |
| Notes |    46 | Normalized | `acbea00519eb74ac13c7a8e1656752afa5ecd124f748eafaab273408b98eb439` |
| Todos |    50 | First raw  | `ea4e2452993a8b39ef6ddd8b896abf82aa85c31f15e23d934a0054057cbcd0a2` |
| Todos |    50 | Second raw | `c24ab1a381ef19d7796eac94ae07eabe275d075a2c7e1ac5be559a8c207dd758` |
| Todos |    50 | Normalized | `591e6ab8ad68b1f166bbabd4ce7222a69d6d00a8b71681add0dc45f4e55bfa16` |

The [web rollback rehearsal](./connected-todos.md#rehearse-a-web-rollback)
passed for both copies of Todos on IndexedDB v1. On 20 December 2026,
the connected Todos client at `ffe6dc8` also upgraded a v1 profile to v2.
The restore client at `edfbce6` recovered the unsent edit on v2 and
retried the lost response without duplicating the server change.

The [macOS recovery test](./exact/connected-todos.md#convert-and-roll-back-a-disposable-copy)
verified the Todos SQLite migration at `71abffe` and the previous embedded
client on one development host. Four application payloads matched across
two clean output directories. [Notes recovery](./notes.md#rehearse-notes-recovery) also passed on 23 December
with two local browser payloads and two modules on the same Mac host.
[Recovery with disposable accounts](./connected-todos.md#rehearse-a-browser-account-rollback)
also passed in Chromium and on macOS. On 28 December 2026 the
[Exact 3 Todos checks](./exact/connected-todos.md#storage-checks-on-28-december-2026)
verified damaged-store handling and recovery in Chromium and both Mac build modes.
The [optimized sign-in and rollback run](./exact/mac-release.md#todos-sign-in-and-rollback)
at `bc72ee4` passed 163 steps in 29 launches on one Mac.
The [browser account rollback](./connected-todos.md#rehearse-a-browser-account-rollback)
at `d91a36d7` also passed with local cookies and the Go reference. Alice's
offline edit remained private when Bob used the older client. Retrying
under Alice produced one database receipt. The separate access check
blocked uploads after membership removal. Both clients used the same
IndexedDB schema.

On 29 December 2026 the [two-version Go and browser rehearsal](./connected-todos.md#rehearse-a-go-and-browser-rollback)
at `b76203e5` passed on one Mac with a synthetic issuer. Restarting Go
required a fresh sign-in. After key rotation and a lost response, the
upgraded client recovered the pending edit with one SQLite receipt.
Restore the browser before reverting the service. Keep the database,
account mappings and browser site data intact.

Independent native builds, signed
binary and mobile rollback, credential recovery with the real provider
and approval of performance budgets remain open.

## Release checks

- **Windows and Linux.** Apply the [PWA-first policy](./README.md#desktop-platform-policy).
  Include desktop browser checks in web QA. Track each approved native exception
  with its product, OS, owner, acceptance test and rollback path. Only those
  products add the corresponding native build and test jobs.
- **Every Native Go or CLI change.** Pair a simulator, switch projects, test revoked
  access and an incompatible host, then reconnect to the last supported client.
  Verify that compatible saves trigger zero native builds and that project data
  stays isolated.
- **Every client change.** Run affected Nx tests, type checks and lint. Build the
  web app and exercise browser interactions. Drive changed native workflows with
  the Contract suite on each affected host. A change to `@vx/<product>` affects both clients.
- **Every UI or SDK upgrade.** Compare screenshots and real interaction on iPhone,
  iPad, Duo, Mac and Android. Check compact and expanded layouts, large text,
  contrast, reduced motion, keyboard access and screen readers. Include the oldest
  supported OS and the current release. Test major SDK betas on the reference apps first.
- **Every service change.** Check OpenAPI compatibility, generated clients,
  authorization across workspaces, migrations and retries with previous clients.
- **Every rollout.** Record the tested revisions, device coverage, failures,
  exceptions, owner and rollback version. Review agent-produced code with the
  same tests and a maintainer who can diagnose failures.

For a major platform redesign, **target at least 90% of existing product screens
requiring no screen-specific source changes**. Count passing screens with unchanged
product UI source divided by all screens in the pre-upgrade inventory. Include
untested screens in the denominator. Track shared-package effort, regressions and
accessibility failures separately. This is a proposed target for future upgrades.
