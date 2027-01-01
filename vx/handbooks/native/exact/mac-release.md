# Compare unsigned Exact 3 Mac builds

Use the [Exact 3 migration setup](./migration.md#run-the-local-pilot) and
the [v1.0 release criteria](../rollout.md#10-release-and-roll-back-the-first-cohort).
This check measures whether the entire unsigned app can be reproduced.
It never uses a signing identity, installs an app, uploads a bundle or
requests notarization.

| Input   | Product                                 | Bundle ID                           | Local module       |
| ------- | --------------------------------------- | ----------------------------------- | ------------------ |
| `todos` | [Connected Todos](./connected-todos.md) | `app.vezham.todos.exact3.connected` | `local/todo-store` |
| `notes` | [Notes](./notes.md)                     | `app.vezham.notes.exact3`           | `local/notebook`   |

Both are pilots. Todos uses disposable local identities and a loopback service.
Notes is local to each device. The comparison fixes the version to `1.0.0`
and the build number to `1` as test inputs. These values do not authorize release.

## Hosted samples on 28 December 2026

Two isolated reports passed archive and payload digest verification.

| Pilot | Revision   | Report                                                                               | Xcode |
| ----- | ---------- | ------------------------------------------------------------------------------------ | ----- |
| Notes | `8950b033` | [First sample](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52306990076)  | 27.1  |
| Todos | `a6bc82c8` | [Second sample](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52310331317) | 26.6  |

Each run lacked its companion sample. Later Xcode 27 jobs at `c656e4ae`
were cancelled before a runner acquired them. The comparator correctly
withheld approval. Keep the local rollback results separate. Compare
only two successful slots from one product, revision, run and attempt.

GitHub cancelled both Xcode 27 jobs in the
[combined run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52324257456)
at `a2e32cfe` before assigning workers. The comparison failed because it
had no reports. [Frontend QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52324257014)
passed at the same revision. The [macOS 26 comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52327423294)
used the same revision. GitHub reported capacity constraints and
cancelled both samples before runner assignment. That attempt produced
no artifacts. A [fresh comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52335130226)
on `1adbfebc` ended after both Apple jobs waited 15 minutes without
runner assignment. [Repository QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52333921354)
passed on the same commit. No Mac compilation ran in this comparison.
At `d7c56177` the [combined macOS 26 retry](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52357099660)
also ended without either slot being assigned. GitHub reported arm64
runner capacity constraints. [Repository QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52345611084)
passed at that revision. No unsigned comparison was possible. Repeat both
slots together when capacity returns.

On 29 December 2026, [run 52395118000](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52395118000)
at `e236744b` also ended without either macOS 26 worker. GitHub cited
arm64 runner capacity. The two jobs had zero steps and produced no
artifacts. The Linux comparison rejected the missing samples.

The [macOS 15 comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52434086792)
at `325a63ea` reached the same capacity limit. GitHub cancelled both
jobs before assignment. Neither ran the Xcode check or compiled either
app. The comparator rejected the absent samples. [Repository QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52434084675)
passed separately. Keep the independent Mac comparison open.

## Independent builds

### Runner availability at 918fe437

The [macOS 26](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52584577209),
[macOS 15](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52588504484)
and [default Xcode 27](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52591341854)
jobs each ended after 15 minutes without an assigned Mac. On all three
attempts the first job ran zero build steps. The second job skipped
and the comparison failed. The new ordering avoided a second request
when no Mac was available. It cannot reserve a runner.

At the pinned Exact revision, the [macOS target selector](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/host/macos/src/select.rs#L1012-L1016)
uses the builder architecture. An Intel build cannot establish the
Apple silicon result. Keep the [local recovery evidence](#fresh-builds-and-archive-replays-on-29-december-2026)
and the hosted comparison separate.

### Compare with Xcode Cloud

Prefer Xcode Cloud for unsigned macOS comparisons in `vx-fe-exact`.
Use the existing [Connected Todos project](../../../tools/native/xcode-cloud/ConnectedTodos.xcodeproj/project.pbxproj).
The worker checks for Apple silicon at startup. Keep Apple’s evidence
separate from GitHub run IDs, installation, signing and recovery checks.

1. Check the team's [remaining compute hours](https://developer.apple.com/documentation/xcode/reviewing-xcode-cloud-usage-data)
   in App Store Connect under Users and Access → Xcode Cloud. Both actions
   consume compute time. Use the included allowance only.
2. Start Xcode's [first workflow setup](https://developer.apple.com/documentation/xcode/configuring-your-first-xcode-cloud-workflow)
   for the reviewed Git revision. Open `vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj`.
   Use the existing ConnectedTodos build-only product under the Vezham team.
   Xcode 27 completed this setup without asking for a distribution record.
   The team granted the Xcode Cloud GitHub app access to `vezham-labs/vx-fe-exact`.
   The app can read code, metadata and pull requests and update checks and
   commit statuses. The connection persists until revoked.
3. Close the first-build prompt. In Xcode's Cloud report navigator, edit
   the workflow. Remove the default **Branch Changes** trigger. Keep only
   **Manual Start → Branch** and restrict it to the reviewed trial branch.
   Pin one macOS and Xcode version. Set `VX_REVIEWED_COMMIT` to the full
   reviewed SHA in this workflow's environment. Add two macOS **Build**
   actions, one for `ExactMacFirst` and one for `ExactMacSecond`. The project
   contains only Release. Leave post-actions and distribution off.
4. Use **Start Build** at that SHA. The guard rejects automatic triggers
   and rebuilds of an earlier job. Apple [isolates actions in temporary environments](https://developer.apple.com/documentation/xcode/configuring-your-xcode-cloud-workflow-s-actions).
   Each [pre-build script](../../../tools/native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh)
   checks the reviewed revision and host, installs pinned tools, and builds
   Todos and Notes from source. Xcode packages the inspected Todos app.
   Notes is a second unsigned comparison in each action. No Notes app record
   is used. The [post-build script](../../../tools/native/xcode-cloud/ci_scripts/ci_post_xcodebuild.sh)
   checks the packaged files against the Exact report before emitting log lines.
5. Confirm the product, repository, revision, two successful actions, workflow
   ID, product ID and build ID in Apple’s authenticated results. A build-only
   product can supply `CI_PRODUCT_ID` without `CI_BUNDLE_ID`. Verify the cloud
   product, project path and scheme. Each actual app still needs its expected
   bundle identifier in `Info.plist`. Save the two original
   post-build logs privately. The [offline verifier](../../../tools/release/xcode-cloud.mjs)
   checks their checksums, the four distinct compilation IDs, toolchain,
   inputs, executable UUIDs and file contents. Use the IDs from Apple and
   the original reviewed SHA. Log checksums alone cannot prove their origin.

```sh
export VX_REVIEWED_COMMIT='<reviewed Git SHA>'
export VX_XCODE_PRODUCT_ID='<Apple product UUID>'
export VX_XCODE_WORKFLOW_ID='<Apple workflow UUID>'
export VX_XCODE_BUILD_ID='<Apple build UUID>'
export VX_XCODE_FIRST_LOG='/private/path/to/first.log'
export VX_XCODE_SECOND_LOG='/private/path/to/second.log'
pnpm nx run @vx:verify:xcode-cloud --skipNxCache
```

Keep the comparison open if an action fails, the logs are incomplete, or
the workflow cannot run both schemes separately. Never combine actions
from different builds. If Apple capacity or setup is unavailable, follow the
[build provider policy](../stable.md#build-providers) and keep the check open.

**Local check on 30 December 2026.** On this Mac both shared schemes packaged
the retained `cdaa956d` Connected Todos application into separate output
directories. Each copy matched all five original file digests and modes.
The local check reused one executable.

### Compare Mac and iOS together on Apple silicon

Use this manual workflow to compare both platforms on a single revision
of `vx-fe-exact`. It uses the same ConnectedTodos project and two shared
macOS schemes as the [Mac check](#compare-with-xcode-cloud). The
[Xcode Cloud GitHub connection](https://developer.apple.com/documentation/xcode/connecting-xcode-cloud-to-github)
is scoped to the repository. The workflow selects a single Xcode project
inside it. The repository connection can read the rest of that repository.

1. Check included hours and create a separate manual workflow on the existing
   build-only product. Choose the reviewed branch, pin Xcode and macOS, and
   use the two macOS **Build** actions `ExactMacFirst` and `ExactMacSecond`.
   Leave signing, distribution, automatic starts and post-actions off.
2. Set `VX_REVIEWED_COMMIT` to the full revision and `VX_XCODE_INCLUDE_IOS`
   to `1` in the [workflow environment](https://developer.apple.com/documentation/xcode/environment-variable-reference).
   Leave the second variable unset for Mac-only builds.
3. Start both actions in one build. Each [pre-build script](../../../tools/native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh)
   checks for an Apple silicon Mac and the iPhoneOS SDK, prepares Exact
   once and builds Todos, Notes and registered offline CRM for Mac. The optional step runs the same
   [unsigned iPhone and iPad archive checks](./ios-archive.md) for all three
   products in private directories. It uses Exact’s worker in rehearsal mode.
   Xcode packages the Mac Todos app. Only checksums and build metadata from
   the device archives go into the action log.
4. Confirm both successful actions and the revision in Apple’s authenticated
   build result. Retain each original `ci_post_xcodebuild.log` and set the six
   review variables from the [Mac check](#compare-with-xcode-cloud) using
   the new build, workflow, product, revision and logs. Run

```sh
VX_STABLE_COHORT=1 pnpm nx run @vx:verify:xcode-cloud:apple --skipNxCache
```

Require both `digests` for macOS and `iosDigests` for iOS. Each must contain
Todos, Notes and CRM. The verifier checks twelve distinct compilation IDs,
one reviewed commit, both scheme identities and the same pinned tools
across the two actions. It compares each app to its counterpart on the
same platform. Keep the inputs, UUIDs, permissions and bytes of every app
file in the comparison. Missing iOS reports, mixed Apple builds and
GitHub runner records cannot satisfy this check.

Every iOS build in the combined workflow now requests compact Objective-C selector stubs.
The worker checks the table layout and branch instructions before emitting a
report. All executable bytes still participate in the comparison. Keep
[earlier mismatches](../rc6.md#rejected-apple-comparison) with their original
workflows. For the historical two-product logs, omit `VX_STABLE_COHORT`.

**Combined verification on 30 December 2026.** Build 4 compiled both
apps, but the local verifier rejected different Todos iOS executable
UUIDs and bytes. The [build change](https://github.com/vezham-labs/vx-fe-exact/commit/325b03bf8a3558fec22b536696a0b5a730401aa3)
used consistent private staging paths, isolated caches and a source timestamp
from Git. Build 5 still differed on both iOS executables, despite matching
source inventories. The [next build](https://github.com/vezham-labs/vx-fe-exact/commit/fef921c6ffe6c4b08701ed3f7a9c48003238539d) requested
reproducible Apple links, limited Swift code generation to one thread
per compilation and recorded section digests in the original pre-build
log. The verifier still checks executable identity and every payload file.
Build 6 passed for [both products on both platforms](./migration.md#verified-migration-on-30-december-2026).
The checks used the original logs from both schemes and eight distinct
compilation IDs. All 78 file-backed iOS sections also matched. Apple reported
29m 56s and 29m 43s for the actions, or 59m 39s of combined elapsed
action time. Use the billing dashboard for actual team usage.

### Apple silicon trial on 30 December 2026

At setup App Store Connect showed all 25 included hours available.
The first Apple build queued for 23 seconds and stopped after 23 seconds.
The script required a bundle ID that the build-only environment omitted.
The [worker fix](https://github.com/vezham-labs/vx-fe-exact/commit/b047a1b2c45048a0a17ac99ef55e8f829c9b3049)
also makes every failed shell check exit explicitly on Bash 3.2.

Build 2 queued for 42 seconds. Both workers compiled the two applications,
then Xcode's script sandbox rejected a recursive copy. The
[project fix](https://github.com/vezham-labs/vx-fe-exact/commit/b34da749c0ad7547dca97f1f9e17bb41e36b095b)
declares each input and output file explicitly and keeps sandboxing enabled.

**Build 3 passed on `b34da749`.** Both actions used macOS 27.3.1 (26C91)
and Xcode 27.3 (27C47). The queue took 9 seconds. The two GitHub checks
for the Apple actions ran concurrently for 13m 02s and 12m 54s. Together
they account for 25m 56s of action time. Use App Store Connect for actual
compute usage, including retries.

For each action, download **Artifacts → Logs** and retain the original
`ci_post_xcodebuild.log` from the ZIP. Check the final `VX_MAC_END` line
against its counterpart in Xcode. Build 3 passed the uncached Nx verifier
using the original logs, product, workflow, build and revision. All four
compilation IDs were distinct. The two builds of each app matched on toolchain,
inputs, five files, modes and executable UUID. Xcode also packaged the
verified Todos application without changing those files.

| App   | Paired build digest on Xcode Cloud                                 |
| ----- | ------------------------------------------------------------------ |
| Todos | `6ce2d43dfd296aef33cdfd390969bb252097c11d32152ecc0dfed1cc3c25baaa` |
| Notes | `8f578b33232c0442d822633608c1b72f8b329aba09c706012db74855c7a89e39` |

The M2 Mac mini ran two clean, sequential samples at [the original trial revision](https://github.com/vezham-labs/vx-fe-exact/commit/b51b7f5c93bc92b245450b8493f77eb606439947).
Each used a separate checkout, temporary home, toolchains and caches.
The low-priority command ran the same pinned dependency and compilation
steps as the Apple worker. It omitted Apple's workflow setup and Xcode
packaging. Both samples used Xcode 27.3 (27C47) on macOS build 25G429.

| Mini sample | Total including setup | Exact CLI | Todos engine + Swift | Notes engine + Swift |
| ----------- | --------------------: | --------: | -------------------: | -------------------: |
| First       |               18m 35s |    2m 47s |           195s + 22s |           195s + 22s |
| Second      |               17m 57s |    2m 44s |           195s + 22s |           194s + 22s |

Both comparisons passed `exact3-evidence.mjs`. Each pair had distinct
build IDs, matching toolchains, inputs, five bundle files, file modes and
executable UUIDs. The four builds took 36m 32s of active elapsed time.
The mini retained the original reports, timings, comparison results and
checksums. Its temporary tools and source copies were removed. Free space
returned to 48 GiB. These runs demonstrate repeatability on one idle host.
Keep this shared machine available for simulator work first. No persistent
GitHub runner was registered.

**Cross-host comparison.** The trials used different commits. Only the
Xcode project, workflow scripts, verifier and tests changed. The staged
app inputs and the four non-executable files in each app matched across
hosts. The executable bytes and UUIDs differed. Both used Swift 6.4.4,
but the reported compiler targets were `arm64-apple-macosx27.3.0` on Apple
and `arm64-apple-macosx26.0` on the mini. This comparison does not establish
the cause. Keep the two sets of results separate. Never pair a mini sample
with an Apple sample.

### Budget for Apple builds

Keep starts manual. Use Nx to identify affected products and reserve
independent comparisons for release candidates and shared runtime changes.
[Apple includes 25 compute hours per month](https://developer.apple.com/xcode-cloud/get-started/)
across the team. Parallel actions consume time individually. Unused hours
expire at the end of the billing period.

The two Mac actions took 13m 02s and 12m 54s. At that rate a full allowance
would cover about 57 Mac comparisons of both apps before retries, rounding
and other team usage. Check the team balance before starting a build. If
the balance is low or unknown, confirm the available allocation first. Keep paid upgrades out of this workflow.

Budget both actions for a [combined comparison](#compare-mac-and-ios-together-on-apple-silicon).
Check actual team usage in App Store Connect before and after a run.
Concurrent work and billing increments can change the total. Keep
GitHub Actions for web and Android and the lab mini for simulator tests.

### Run the two samples

The GitHub commands here document the previous procedure. Use the
[combined Xcode Cloud workflow](#compare-mac-and-ios-together-on-apple-silicon)
for new comparisons.

Once a reviewed revision is on `timeline`, run **Compare Exact 3 Mac releases**
with the full frontend commit SHA. Choose `both` for a cohort check or
`todos` or `notes` to investigate one product. The
[manual comparison](../../../../.github/workflows/exact3-mac-compare.yml)
calls the [read-only worker](../../../../.github/workflows/exact3-mac-sample.yml)
twice in sequence. GitHub requests the second Mac only after the first
job succeeds and saves its reports. This requires only one available Mac at
a time, but a full comparison can take longer. Each job still needs a fresh
Apple silicon runner with the same macOS and Xcode versions. Verify that
the runner identities differ and retain the JSON reports with the job URLs.

Both jobs must run in the same workflow attempt. After a failure,
rerun the entire workflow, including the first job. A skipped job, old
attempt, duplicate slot or mismatched commit fails the comparison.
Neither job needs signing credentials, registry credentials for the
React product, a device nor a simulator.

Leave both compatibility options off for the default runner. If that
pool is busy, select **one** of `use_macos_26` or `use_macos_15`. The
[macOS 15 image](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-Readme.md)
must provide Xcode 26.3 build 17C529 on Apple silicon. The worker sets
`DEVELOPER_DIR` for that job and checks the compiler before building.
Both jobs use the same option. Selecting both options skips both workers
and fails comparison. The pinned Exact Mac builder selects its target
from the host architecture, so Intel runners cannot replace these workers.

With `both`, each of two workers prepares Exact once, then builds Todos
and Notes in separate temporary folders. Each product still has two
independent builds. Both comparisons must pass in the same attempt.
This uses two Mac jobs instead of four for a full check.

Each worker retains a JSON report per product for 14 days. The artifact
name includes the product, slot, attempt and frontend SHA. Only the report
is uploaded. The Mac app, symbols and project files stay on the runner.
Download both artifacts and extract `exact3-first.json` and
`exact3-second.json` together. Compare their SHA-256 values with the job
summary and keep both files with the review record.

The [comparison tool](../../../tools/release/exact3-evidence.mjs) checks
the requested product, revision, tool versions, dependency locks, eight
staged inputs and the app manifest. It recomputes each build digest before
comparing the two payloads. The workflow also checks the repository, branch,
run ID and attempt. The two slot names identify jobs. The sampler also
issues a fresh `buildId` for each build. Review the runner details
separately to confirm the jobs used independent machines.

To review saved reports offline, use the reviewed frontend SHA and the
directory containing the two extracted files.

```sh
node vx/tools/release/exact3-evidence.mjs todos "$reviewed_sha" \
  "$reports/exact3-first.json" "$reports/exact3-second.json"
```

The offline command checks the reports against each other and the supplied
revision. Compare its two JSON hashes with the original job summary before
relying on downloaded files.

The existing [pilot workflow](../../../../.github/workflows/pilot-compare.yml)
checks web assets only. Keep its results separate.
The new worker builds the actual Mac executable using Exact 3.

## Check for duplicate reports

Use the [report verifier](../../../tools/release/exact3-evidence.mjs) on
the two original JSON files. It rejects two paths to the same file,
a copied report under a second name, a repeated build ID and a mix of
old and current report formats. The build ID stays outside the unsigned
app and its digest. It identifies one sampler invocation. It cannot prove
who ran that invocation or where it ran. Check the job provenance and the
saved report hashes before using GitHub results.

Current Mac comparisons require two different UUIDs in `buildId` and
one matching executable UUID in `symbolUuid`. The external symbol ZIPs
can be identical. The tool labels older local pairs without build IDs as
archived and rejects them when their symbol ZIP hashes are identical.
Those older reports have no other way to distinguish a second local run
from a copy. The workflow always requires build IDs.

## Rehearse locally

Use clean checkouts. Start at the frontend root on Apple silicon.
The [build helper](../../../tools/native-kit/exact3-work.mjs) creates a unique
private staging directory under the resolved temporary directory. It keeps
the full path at 96 bytes so object file paths have a consistent length
at link time. Choose a short `TMPDIR` on a volume with room for compilation.
The helper sets the eight private source copies to mode `0644` and runs
the compiler and the temporary app copy with umask `022`. The staging
directory is mode `0700`. The worker restores the caller's mask after
each operation. It compares the original app without rewriting it. The
[shared runner](../../../tools/native-kit/exact3.mjs) verifies the Exact revision.
Use the pinned Rust toolchain with `rust-src`, Bun, esbuild and TypeScript
from the [setup](./migration.md#run-the-local-pilot). Set
`EXACT_TS_TOOLS_DIR` to the directory containing `lib/tsc` and `bin/esbuild`.
Release compilation also builds Rust's standard library. Prime its separate
lockfile using the same fetch setting as the pinned Exact builder.

```sh
(
  cd "$EXACT3" &&
  cargo fetch --locked --target aarch64-apple-darwin &&
  RUSTC_BOOTSTRAP=1 cargo fetch --locked --manifest-path "$(rustc --print sysroot)/lib/rustlib/src/rust/library/Cargo.toml"
)
pnpm nx run @vx:test:release --skipNxCache
```

Allow room for a fresh Swift cache, Rust intermediates and symbols. Run
one sample at a time. Each invocation creates a temporary build directory,
prints a JSON report, then removes that directory. `VX_MAC_REPORT` saves the
report at a new absolute path. Use the same product in both commands.
Replace `todos` with `notes` for the other pilot.

```sh
reports=$(mktemp -d)
VX_MAC_REPORT="$reports/first.json" pnpm nx run @vx:sample-exact3-mac:todos --skipNxCache
VX_MAC_REPORT="$reports/second.json" pnpm nx run @vx:sample-exact3-mac:todos --skipNxCache
node vx/tools/release/exact3-evidence.mjs todos "$(git rev-parse HEAD)" \
  "$reports/first.json" "$reports/second.json"
```

## Repeatable Todos rollback

On 28 December 2026 two clean local builds of `5930ca1`
matched on Apple silicon. The first ran in the main checkout with
`umask 077`. The second used a separate checkout, frozen offline
dependencies and `umask 022`. Each build had a fresh compiler directory.
All eight inputs, the toolchain, file permissions and five unsigned app
files matched. The app files also matched the [previous sign-in run](#todos-sign-in-and-rollback).

Each temporary copy passed 163 steps in 29 launches. Both checked
rejection of a malformed sign-in, SQLite rollback with two private
queues, a second upgrade and one server write per original operation.
The restore executable and Go fixture hashes matched across both runs.
All 51 release tests passed in both checkouts. A copied report failed
the [duplicate check](#check-for-duplicate-reports).

| Evidence              | Value                                                              |
| --------------------- | ------------------------------------------------------------------ |
| Frontend              | `5930ca101dd69f6d194dae754e307d459dd80071`                         |
| First build ID        | `5ac6f81e-ced3-447b-b5af-010a3384d342`                             |
| Second build ID       | `0e35a940-12bd-4a76-9581-83543b6819cd`                             |
| Build digest          | `1d30d82b27030c78b72241b3cc76f8cc1b565337f5775e1084d4445a43ff0b9c` |
| Executable SHA-256    | `09fff0263d5bdb9b80a42f77483edf14f6dccc9a9694b711c0993322d75d231f` |
| arm64 UUID            | `A0CAC3E8-8F45-3ECF-BEEF-FC8CED11E9D5`                             |
| First report SHA-256  | `480759eb93b5a92b5de82384e3f46364533cc82285f48b2c05ddb9533681e6f8` |
| Second report SHA-256 | `6d09cc99392aff9a8cfac4744a329d5857bc1d673378d16c405c07a54e55795d` |

Recheck the ignored reports on the original workstation from the
frontend root. These two builds used one Mac. The independent GitHub
jobs remain open.

```sh
revision=$(git rev-parse 5930ca1)
reports="apps/todos-native/target/exact3/reports/$revision"
node vx/tools/release/exact3-evidence.mjs todos "$revision" \
  "$reports/rollback.json" "$reports/repeat.json"
```

## Todos queue integrity

On 28 December 2026 the [local rollback target](#rehearse-a-todos-release-rollback)
passed on `106f0d33`. The `integrity` suite added a launch with two
[edits sharing a single operation ID](./connected-todos.md#duplicate-operation-recovery-on-28-december-2026).
The app rejected that copy before showing the list. The other launches
preserved the valid queues through rollback and replay. The runner
verified all 166 steps in order across 30 launches and confirmed that
the original unsigned bundle stayed unchanged.

The older `admission` suite has 163 steps. For reports with build IDs,
the [reader](../../../tools/release/exact3-evidence.mjs) accepts that
sequence only with the archived pre-validation `connected.ts` hash.
The `5930ca1` pair still passes its historical comparison.

Both local rollback runs used fresh data and separate copies of the
same optimized Mac app. The replay at `837e4f68` verified the original
eight inputs, five payload files, API and restore client. Its ordered
launches and results matched the first run. A second clean compilation
stopped at 419 MiB free. The independent build check remains open.
As in the [measurement rehearsal](./measure-todos.md#optimized-results-on-28-december-2026),
a local disk monitor reclaimed private Rust intermediates after compilation.

| Evidence                         | Value                                                              |
| -------------------------------- | ------------------------------------------------------------------ |
| Frontend                         | `106f0d332846e4262ee3507bbbd055eb721a86f8`                         |
| Build ID                         | `86561094-4e2c-4b24-aec8-9c2f140a879e`                             |
| Build digest                     | `264a5dda26b2ba390dc6cf1bf541dff3f36788bf6c6b48a53108fc89afa94aa5` |
| arm64 UUID                       | `42139392-3E8C-3F0C-8C12-D33E557FC1BE`                             |
| `rollback.json` SHA-256          | `0cb7b524a2f42475514520bed7be807c799e6975618e0ff80428ce1fd06746b5` |
| `replayed-rollback.json` SHA-256 | `fbaa8ae3f314056b624570098e9a3722108dee265544f930bb525c5c33edc4b0` |

## Todos sign-in and rollback

On 28 December 2026 a clean local build of `bc72ee4` passed 163 steps
in 29 launches. The 67 anonymous steps cover storage and recovery. The
96 steps with local identities include a [rejected sign-in](./connected-todos.md#validate-access-before-showing-cached-tasks)
before a second account opens the app. The check kept the queued task
private and preserved the original SQLite snapshot.

The report is stored locally at
`apps/todos-native/target/exact3/reports/<full-commit>/rollback.json`.
The shared TypeScript source was the only one of the eight staged inputs
that changed from the [previous run](#todos-storage-checks). This run
verifies one local optimized build. An independent build comparison for
this revision remains open.

| Field          | Value                                                              |
| -------------- | ------------------------------------------------------------------ |
| Build digest   | `9262878b0f6528cce44c7ad7f1cae4cb9dc5c922576e6d19686cb1ab204f43ed` |
| arm64 UUID     | `A0CAC3E8-8F45-3ECF-BEEF-FC8CED11E9D5`                             |
| Report SHA-256 | `ac099cc9863468f96d6792d69fab86621be2c25ea7152ff6fddbfba67c6dfad6` |

## Todos storage checks

On 28 December 2026 a clean local build of `0885ea0` passed the
[rollback target](#rehearse-a-todos-release-rollback) with 159 steps
in 28 launches. The local JSON report lives in the ignored directory
`apps/todos-native/target/exact3/reports/<full-commit>/rollback.json`.

Two earlier attempts stopped at the 700 MiB free-space guard. Neither
produced a pass report. At `2bef8aa` the run stopped during signed-in
recovery. At `d5f648b` it stopped during compilation. Inspecting that
run showed the compiler files lived under the staged app, separate from
the output bundle. The local runner now removes the private staged
`source/.exact/build/macos/work` directory after checking the build
and before unpacking symbols and starting recovery. Keep enough free
space for compilation itself. The completed run verified the application
and symbols on one Mac. A comparison on independent runners remains open.

| Field          | Value                                                              |
| -------------- | ------------------------------------------------------------------ |
| Build digest   | `d7d122ba0a89fa2477c11d16bd2f15ed84db7a68e7e511c9845c1f494fff8a40` |
| arm64 UUID     | `A0CAC3E8-8F45-3ECF-BEEF-FC8CED11E9D5`                             |
| Report SHA-256 | `d3f2250a2004970d96e05406156617efdbed87bdf4a3fef6d76a13882b411a63` |

## Measure a Todos release

Use [the optimized measurement target](./measure-todos.md#measure-the-optimized-mac-client)
for signed-in sync, first frame, memory, scrolling and editor input.
It writes a `performance` section and needs no previous client. Run the
rollback target separately with a fresh report path to check migration
and restore.

## Rehearse a Todos release rollback

Use the [connected test setup](./connected-todos.md#reproduce-locally).
Set `TODO_API_BIN` to the local Go service and `TODO_RESTORE_MAC` to the
trusted, cached development app. Use a clean checkout, Chrome and the
same Exact tools as the comparison. This target compiles a fresh optimized
Mac app. Allow room for the compiler and debug symbols and avoid competing
builds on a low-space Mac.

```sh
reports=$(mktemp -d)
VX_MAC_REPORT="$reports/rollback.json" pnpm nx run todos-native:test-exact3-release-rollback --skipNxCache
```

The [release driver](../../../../apps/todos-native/exact3/connected/release.mjs)
uses only the app produced by that invocation. It verifies the unsigned
manifest, copies the app into a temporary directory and applies an ad hoc
signature to the copy so the standard Mac test can verify its resources.
It checks the Mach-O UUID and all resources again. There is no Apple
account, team signing identity, installation or upload in this process.

The driver runs the anonymous and signed-in [recovery scenarios](./connected-todos.md#signed-in-workspace-recovery)
against the loopback Go service, disposable SQLite files and Chromium.
The old client opens a rollback copy. The optimized app reopens the
re-upgraded database and retries the pending edit with its original ID.
The [two-account handoff](./connected-todos.md#two-accounts-across-mac-and-web)
also imports an offline browser edit and checks both accounts' receipts
in Go. The current suite has 166 steps in 30 launches. It includes five
[damaged-store checks](./connected-todos.md#recognize-a-damaged-store)
and a sign-in with an invalid first page. The driver checks that the
cached client, Go service and original unsigned app retain their
pre-test hashes.

The development host includes an Exact transport diagnostic. For this
release the generated `appTransportProbeMetrics` returns `nil` because the
plan uses the Swift module's `URLSession` for requests. The two modes check
their respective probe shapes. Both require every scripted step, visible
and hidden text assertions, operation IDs, stored queue and server state.
The [launch checks](../../../tools/native-kit/exact3-probes.mjs)
also require both ordered sequences through restart. The report's
`rollback` section records the actual labels and step counts and the hashes
of the Go and cached Mac executables. It contains no task titles or credentials.
This is a local recovery check. Distributing a signed build and restoring
a production tenant require separate approval.

## Rehearse a Notes release rollback

Start with the [local build setup](#rehearse-locally) and select a
[trusted Notes restore client](./notes.md#reproduce-the-checks) using
`NOTES_MAC_APP`. Keep the workspace clean. This test uses a temporary
notebook and requires no Go service, account or installed user database.

Run each command from the repository root. The two builds run in sequence.
Use a new reports directory each time.

```sh
reports=$(mktemp -d)
revision=$(git rev-parse HEAD)
VX_MAC_REPORT="$reports/rollback.json" pnpm nx run notes-native:test-exact3-release-rollback --skipNxCache
VX_MAC_REPORT="$reports/repeat.json" pnpm nx run notes-native:test-exact3-release-rollback --skipNxCache
node vx/tools/release/exact3-evidence.mjs notes "$revision" \
  "$reports/rollback.json" "$reports/repeat.json"
```

The [shared driver](../../../tools/native-kit/exact3-recovery.mjs) signs
only a disposable copy. It verifies the original manifest and the signed
copy before and after the app runs. The [Notes driver](../../../../apps/notes-native/exact3/release.mjs)
also checks the cached executable hash and requires all 12 launches in
order. The [recovery tests](./notes.md#optimized-mac-recovery) cover the
first edit, schema rollback on failure and reopening an upgraded file
with the previous client. A successful build-only sample carries no
rollback evidence.

For either product, review the build digest and the separate rollback
result. For the local command, rollback data in either report requires
two local reports with matching launch records and matching fixture
hashes. The [probe verifier](../../../tools/native-kit/exact3-probes.mjs)
checks the ordered labels and step counts for each report. The current
Todos suite requires the label `integrity` and all 30 launches,
including `duplicate-operation` and `invalid-proof`. Archived reports
retain their own sequences of 29 (`admission`), 28 (`storage`),
24 (`handoff`) or 22 (original) launches.
The verifier rejects a missing check, a changed order or a mix of
build-only and rollback reports. The regular build comparison stays separate from local recovery.

## Compare two builds and test recovery on the first

The [Notes recovery workflow](../../../../.github/workflows/exact3-notes-rollback.yml)
builds the same unsigned app twice. The first build must recover a notebook
after a write from the earlier client. This manual workflow is separate from the
credential-free [Mac comparison](#independent-builds). It needs no simulator,
Apple signing identity, tenant or running development Mac.

### Prepare the private client

Use the cached development app already verified in the [local Notes
rollback](#rehearse-a-notes-release-rollback). Select it with
`NOTES_MAC_APP`. Only the known client with the pinned manifest and
signature passes. From the frontend root on macOS run the following
commands to create a private directory outside the checkout.

```sh
private=$(mktemp -d)
node vx/tools/release/exact3-notes-restore.mjs pack "$private/transfer"
```

The [packer](../../../tools/release/exact3-notes-restore.mjs) creates
`transfer/notes-restore.gz` and prints its SHA-256. Keep the original digest
with the release review. Check a round trip locally with the printed digest
in `VX_NOTES_PACKAGE_SHA256`. Opening requires a fresh destination under
`transfer`. The gzip stream contains only the concatenated file contents.
The [pinned manifest](../../../tools/release/exact3-notes-client.json)
supplies the file names, permissions, byte counts and hashes. The reader
limits output to 74,284,840 bytes and checks every file before writing it.
Use the helper for extraction.

```sh
node vx/tools/release/exact3-notes-restore.mjs open "$private/transfer"
```

After approval, use the **private** `vezham-labs/vx-native-builds` repository
to store this single package as a release asset named `notes-restore.gz` under
the tag `notes-restore-mac-v0`. Keep it out of the public repository and
its artifacts. No job builds or publishes the previous client.

### Configure the protected job

Before dispatch, restrict the [GitHub environment](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
`exact3-notes-recovery` to the `timeline` branch in `vx-fe-exact` and set a required
reviewer for the workflow, revision and tool pins. Configure these values
only in that environment.

| Name                      | Purpose                                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VX_NOTES_RESTORE_READ`   | Environment secret with read access to the contents of the private build repository only. The first job uses it in the download step before checking out any project code. |
| `VX_NOTES_PACKAGE_SHA256` | Environment variable containing the separately reviewed lowercase digest of the package. A replacement package needs its own review.                                       |

The first job uses a GitHub-hosted `xcode-27` runner. Configure the second
job to use the same image through `VX_IOS_RUNNER` or leave that variable
unset. Keep the lab mini available for QA. Only the first job obtains the
client. Review every action and script on the first runner before granting
access to the client. Neither job uploads an app, database or private package.

### Verify the results

After publishing the reviewed workflow, choose `timeline` and enter its
full commit SHA. The first job checks that the source repository for the
asset is private, verifies the package before extraction, then checks the
signature, executable and all 13 files against the reviewed client.
It exercises a temporary ad hoc copy of the new optimized build and checks
the pinned client again after recovery. The second job independently
builds the same source without the restore asset.

Download `exact3-first.json` and `exact3-second.json` within 14 days.
Compare both file digests to the original job summary and confirm the
two jobs used independent runners. Run the following command to repeat the comparison locally.

```sh
node vx/tools/release/exact3-notes-pair.mjs "$reviewed_sha" \
  "$reports/exact3-first.json" "$reports/exact3-second.json"
```

The [comparison](../../../tools/release/exact3-notes-pair.mjs) requires
the same commit, run and attempt, distinct build IDs, identical toolchains,
inputs, unsigned payloads and executable UUIDs. The first report
must carry all 73 recovery steps in the expected order across 12 launches.
The second is a build-only report. A failed job requires rerunning both.
A local archive, an earlier workflow attempt and an incomplete set of
probes cannot qualify a pair.

### Local verification on 28 December 2026

At `07a5f48b` the local package round trip verified the pinned 13-file
manifest and rejected a wrong digest, an occupied destination and a
modified client. Two packages with matching outer digests tested bad
component bytes and output one byte over the limit. Both failed without
leaving a partial app. The same recovery function used by the protected job
passed 73 steps across 12 launches with the archived `ba7ef177` optimized
app. It preserved the unsigned payload and original notebook. That app
predates the updated header. All 94 release-tooling tests passed. The
workflow tests used fixtures. The hosted workflow has yet to run with
the private asset and the current source. The development app’s 30-step check remains separate.

### Current Notes header and both optimized Mac replays

The clean Notes build at `69a18011` passed 73 steps in 12 launches,
including recovery with the earlier client. Keep the original archive
report hash `00d64a1f0a64cb560afcd7874a10e027391d3cf9a74ab1839f546eca37b4b6cc`
with that build. A clean checkout of `50372792` verified the original
inputs, toolchain and unsigned payload before replaying each archive.
The Mac used isolated working copies and disposable data.

| Product | Original revision | Steps | Launches | Replay report SHA-256                                              |
| ------- | ----------------- | ----: | -------: | ------------------------------------------------------------------ |
| Todos   | `106f0d33`        |   166 |       30 | `3488383e96c0fd1d90d51724a408f87807b68bb2402e4101eab1dad4d9921ddb` |
| Notes   | `69a18011`        |    73 |       12 | `bd1d0fbd7e421e468618913d18a590fc8ff3e460c285e941f46462b6f2d7c223` |

The replay reports are in
`dist/release/503727921e495ecbe08e03a6e6c84494b8b783f4/mac/`.
Keep these results separate from the two fresh hosted builds and the
protected recovery job. Use the same image for both comparison slots.
The optional `use_macos_26` input selects a compatibility run on
GitHub's Apple silicon macOS 26 image. Leaving it off preserves the
configured runner and the Xcode 27 default.

### Replay after the Notes comparison change

On 29 December 2026, a clean checkout of `ca0b72ae` replayed the same
archives with the same verified toolchain, fixtures and staged inputs.
The 166 Todos steps in 30 launches and 73 Notes steps in 12 launches
matched the earlier reports. Only the verifying Git revision changed.
The signed-out restart, interrupted SQLite conversion, workspace
isolation and lost-reply retry checks all passed with disposable data.

| Product | Replay report SHA-256                                              |
| ------- | ------------------------------------------------------------------ |
| Todos   | `7193597da6463e059b4bab4f849616dcdbbd4c46f7f22a315d16c5847d87295e` |
| Notes   | `87ab2d95671013cbbb148b8fe3f6e7ad0862b8453dcc114c9f50931aa5ec5369` |

An independent hosted Mac build comparison and distribution signing
rehearsal remain open.

### Fresh builds and archive replays on 29 December 2026

The public frontend revision `cdaa956df3282d269ae7cfe7d4aac98f2f7bc970`
had a different pnpm lockfile. The archive check refused the older inputs.
A clean checkout then built each optimized app on the same Apple silicon
Mac with Xcode 27.2, Exact `c4ad1946`, Rust 1.100.1 and Bun 1.4.5.
The staged product inputs, unsigned app manifests and recovery results
matched the earlier Todos (`106f0d33`) and Notes (`69a18011`) builds.

| Product | Steps per run | Launches per run | Unsigned app digest                                                |
| ------- | ------------: | ---------------: | ------------------------------------------------------------------ |
| Todos   |           166 |               30 | `da1b8c1c1d60d59025530c58b4a768c95fcdd1ee8bbfbc7b0db72846cda7a6e7` |
| Notes   |            73 |               12 | `b8c059126ce95290c993c32768b22da87e27e7d7a8e2fb3044afb1959ea5dea5` |

Both fresh runs passed. A separate replay from the retained copies repeated
all 239 steps and 42 launches. Each replay matched its original build ID,
report digest and complete sequence of observations. Todos used local test
accounts and the Go fixture from `436aef2`. Private operations survived
the SQLite rollback and only their owners replayed them. The previous Notes client
reopened the upgraded copy and saved a follow-up edit. The source
database stayed intact.

| Product | Original report SHA-256                                            | Replay report SHA-256                                              |
| ------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Todos   | `47a36591e0452fe6ff3abb6db4c1d1491e75d4d113d4f31bf4decc380ef83546` | `faca90bccf5874c047fc168b6cb1125b48b2c08943a21fb02c7141bcee35934b` |
| Notes   | `1352f3b073537acb1884aa8a9dff0a72811a322335eba852647d5b1db73fdce8` | `616b161744825cd25dad1a7b37c1f737e7f3d5e4e015cd841b0870b0fc1d8947` |

The local archives are under
`apps/<product>-native/target/exact3/reports/<revision>/retained`.
The original and replay reports are under `dist/release/<revision>/mac-local`.
For a replay, supply the original report digest from the table.
The [hosted comparison](../hosted-builds.md#pilot-results-on-29-december-2026)
still needs two independent Mac workers.

## Replay a local rollback without compiling

Use this option after test or handbook changes on a Mac with limited
space. Keep the current toolchain and the trusted restore client from
the original run. For Todos also keep Chrome and the local Go binary.
Run one product at a time from a clean checkout. The new targets run
locally without the Nx task cache.

### Save a successful build

On a Mac with room for a full build, follow the
[Todos](#rehearse-a-todos-release-rollback) or
[Notes](#rehearse-a-notes-release-rollback) setup. Choose a new archive
directory outside Git. This example runs the full build once.

```sh
folder=$(mktemp -d)
VX_MAC_ARCHIVE="$folder/todos" pnpm nx run todos-native:test-exact3-release-rollback --skipNxCache
```

Save the printed rollback report SHA-256 separately with the original
revision. The [archive helper](../../../tools/release/exact3-archive.mjs)
creates a private directory containing only the unsigned app and
`rollback.json`. It refuses an existing directory. Use only a local
archive from a trusted build. The report digest checks for changes
since the build. It cannot establish who created an unknown app.

### Repeat the checks

Use the frontend revision and Go binary that produced the archive.
The `436aef2` server expects the original grant format. Later helpers
require [an expiry field](../connected-todos.md#local-ticket-expiry).
Mixing them can fail even when the app and Go hashes match.

For the `cdaa956d` archive, start in a clean checkout of that revision
with the [pinned tools](./migration.md#run-the-local-pilot). Set `target`
to the original Mac's absolute Todos target directory if the cached
files live in another checkout. Keep the original restore client.

```sh
export EXACT3="$(cd ../exact3 && pwd -P)"
export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
export RUSTUP_TOOLCHAIN="1.100.1"
target="$PWD/apps/todos-native/target"
export TODO_API_BIN="$target/exact3/tools/todo-api"
export TODO_RESTORE_MAC="$target/clients/63088f42c58a9f98221b245c/app.vezham.todos.lab/macos/Connected Todos.app"
revision=cdaa956df3282d269ae7cfe7d4aac98f2f7bc970
archive="$target/exact3/reports/$revision/retained"
reports=$(mktemp -d)
VX_MAC_ARCHIVE="$archive" \
VX_MAC_ARCHIVE_SHA256="47a36591e0452fe6ff3abb6db4c1d1491e75d4d113d4f31bf4decc380ef83546" \
VX_MAC_REPORT="$reports/replay.json" \
pnpm nx run todos-native:replay-exact3-release-rollback --skipNxCache
```

For Notes, set `NOTES_MAC_APP` and use `notes-native:replay-exact3-release-rollback`
with its own archive and digest. If the staged source, toolchain,
restore executable, Go fixture or any archived app file differs, stop
and build a new archive. Never replace the expected digest to get
past a failed check.

At `b5f8b3a7` the [Todos runner](../../../../apps/todos-native/exact3/connected/run.mjs)
uses a new site inside the private build folder for every release
rehearsal. A previous site without a matching Exact build record had
blocked a retry. Leave that site alone. The fresh site is removed
with the temporary build folder. Both optimized suites matched their
original results across 166 Todos steps and 73 Notes steps. The previous
five-file web output retained its original digest.

The runner signs a temporary copy and repeats the full recovery suite.
The result has `kind` set to `rollback-replay`. It records the original
commit, the checkout that ran the tests in `verifiedAt` and the original
report hash. It cannot supply either slot in the independent build
comparison.

On 28 December 2026, `a04b7b5b` replayed the retained Todos app from
`106f0d33`. All eight staged inputs and five Mac files matched. The app
passed all 166 steps across 30 launches, including the updated
[browser transfer](./connected-todos.md#check-a-browser-transfer).
The replay report SHA-256 was `151cf7f985b2db5a4e9152e4a8c10a4938a443622d24f161d0242dfc61e2d39d`.
The archive came from the earlier verified app and report. The new
full-build save option still needs a clean compilation.

The same command for Notes refused the `ba7ef17` app before signing
because `app.contract` had changed. A clean checkout of `a04b7b5b`
then installed frozen dependencies offline. A local disk monitor
stopped compilation at 533 MiB free. It produced no app or rollback
report. The [browser run](./notes.md#current-header-check) passed.
All 67 release tests passed locally.

### Test the archived client against a newer Go service

Match the archive to the current staged app inputs. The shared controls
added `ui.contract` and `controls.contract`. The earlier `cdaa956d` receipt
above predates those files and fails validation in this checkout. Keep
that example with its historical revision.

The following example uses [the 31 December builds](#repeated-local-builds-on-31-december-2026)
at `fbbe3428` and the [verified Go builds](../service-recovery.md#local-evidence-on-31-december-2026).
Run it in a clean checkout with the pinned tools, `TODO_RESTORE_MAC` and
`NOTES_MAC_APP` set to the original restore clients. These private paths
are specific to the development Mac. For a different archive use its
original program, receipt hash and restore clients. The previous Go
binary identifies the archive. Only the candidate handles requests.

```sh
set -eu
rev=fbbe3428c0c0b0819ad08b382ce7b969d2e13c41
candidate=222bf8e9f9e3d7c7892f212c341e5234b3e0492a
export VX_TODOS_MAC_ARCHIVE="$PWD/apps/todos-native/target/exact3/reports/$rev/retained"
export VX_NOTES_MAC_ARCHIVE="$PWD/apps/notes-native/target/exact3/reports/$rev/retained"
export VX_TODOS_MAC_ARCHIVE_SHA256=cfc5a5696c7b143bb3bfe30447b69415b95b0006256f5e97e83b4b20db212bec
export VX_NOTES_MAC_ARCHIVE_SHA256=4d5912685d9e9d31933511dad4133f57cf08ddd8b6e14f061c97e99e429e248c
export TODO_PREVIOUS_API_BIN="$PWD/dist/release/$rev/workspace-review/api/candidate"
export TODO_API_BIN="$PWD/dist/release/$candidate/crm-review/api/candidate"
printf '%s  %s\n' \
  5090735bc2ed7a04552e8b7bd92a191e726ed5693f60e1a3b96e705b9269b6c2 "$TODO_PREVIOUS_API_BIN" \
  6605f23a4d2cfcd266b155d629db091c3e7b66dff52f6486d4cb4fa7c8b9f28a "$TODO_API_BIN" | shasum -a 256 -c -
reports=$(mktemp -d)
export VX_MAC_API_REPORT="$reports/compatibility.json"
VX_MAC_ARCHIVE="$VX_TODOS_MAC_ARCHIVE" \
VX_MAC_ARCHIVE_SHA256="$VX_TODOS_MAC_ARCHIVE_SHA256" \
VX_MAC_REPORT="$VX_MAC_API_REPORT" \
pnpm nx run todos-native:test-exact3-current-api --skipNxCache
VX_MAC_ARCHIVE="$VX_NOTES_MAC_ARCHIVE" \
VX_MAC_ARCHIVE_SHA256="$VX_NOTES_MAC_ARCHIVE_SHA256" \
VX_MAC_REPORT="$reports/notes.json" \
pnpm nx run notes-native:replay-exact3-release-rollback --skipNxCache
shasum -a 256 "$VX_MAC_API_REPORT" "$reports/notes.json"
```

Retain both reports privately. Record their digests separately before
[measuring startup](./measure-mac-start.md#measure-an-archived-app-with-a-newer-go-service).
Notes uses its local notebook and never connects to the Todos service.

On 29 December 2026 the original Todos and Notes replays reproduced both
[report hashes](#fresh-builds-and-archive-replays-on-29-december-2026).
The separate compatibility run at `467efd15` used Go `1e56b85` and
matched all 166 Todos steps across 30 launches. Both owners recovered
their own queued operations. The unsigned archive stayed unchanged.
The runner rejected an incorrect original server and an identical
candidate before launch. Neither rejection produced a report.

The `mac-api-compatibility` report SHA-256 was
`1ba7fcf1b14cc66591ab7d291c89795068d926a8f6a4bd4b58a63dfd8e9f00c1`.
This checks client compatibility only. Independent builds and signed
rollback still require their own evidence.

### Interrupted conversion

The [interrupted SQLite rehearsal](./connected-todos.md#recover-after-the-converter-stops)
at `1355fc18` used the verified `106f0d33` Todos archive. The cached
client opened a recovered schema-1 copy. The optimized app then opened
a recovered schema-2 copy. Both private queues survived. Only their
owners replayed the operations. The 166 AppKit steps across 30 launches
passed. The two interruptions occur in the converter outside the app
launches. The local replay report SHA-256 was
`4455943663dc34d8ec56d0c4c6fdbc02f1c40abf0e32958d71a77686bcd6517f`.

## Review the evidence

The [sampler](../../../tools/release/exact3-mac.mjs) stages the same
[inputs](../../../tools/native-kit/exact3-stage.mjs) as the functional tests.
It requests an offline, unsigned direct release and checks the app ID,
version and architecture. On Apple silicon the [pinned linker settings](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/apple/tool/src/build/swift_link/macos_release.rs#L69-L72)
keep an embedded ad hoc linker signature even with `--unsigned`. The
sampler requires this stamp and rejects a team signature, a provisioned
bundle or a separate signature over the app resources. The
[manifest](../../../tools/native-kit/exact3-payload.mjs) covers every file
in the app, using its relative path, permissions, length and SHA-256.
It requires the compiled TypeScript, the correct plan digest, expected
module operations and no extra grants. It rejects symbolic links.

Compare the fields in order.

1. Check the frontend commit, Exact revision, SDK build, OS build, compiler
   versions, TypeScript tool hashes and dependency lockfiles.
2. Check the staged input list and the hashes for each file.
3. Inspect any differing app entries. Preserve the complete executable in
   the comparison, including the Mach-O UUID and linker output. Investigate
   mismatches before promotion.
4. Check `symbolUuid` against the final executable. On Apple silicon the
   [symbol check](../../../tools/release/exact3-symbols.mjs) reads only the
   expected DWARF entry from the dSYM ZIP, requires the same arm64 UUID
   as the stripped executable and checks the debug info and line table.
   Keep each ZIP digest. Archive metadata can differ between builds, so the
   external ZIP digest does not enter the app comparison. A local report
   from before this check can be compared with another such local report.
   It provides no automated symbol evidence. GitHub reports require a UUID.

A local repeat covers one workstation. Independent builds, release signing,
performance budgets, rollback and owner approval remain separate gates.

## Local evidence on 28 December 2026

See the [Todos comparison](#two-clean-builds-with-rollback) and
[Notes comparison](#two-clean-notes-builds) for the local results.

The connected Todos release plan passed on Apple silicon with Xcode
27.2, Rust 1.100.1 and the pinned Exact 3 checkout. A clean export from
`c95147b` matched all eight app inputs staged by the shared runner.
The signature check accepted an arm64 linker stamp and rejected a
signed development bundle. All 41 local release tests passed, including
the eight Exact 3 checks for staging, manifests, signatures and workflow
behavior.

Free space fell below 575 MiB during the optimized Rust build. The local
disk guard stopped the rehearsal before the app and symbols were produced.
The guard was local to this rehearsal. Allow more space for a full run.
A later build of Todos at `0a8c9e7` resumed in its own temporary directory
after a second stop for disk pressure. It produced an 8,294,448-byte
arm64 executable with SHA-256
`3530cea669f103dd508a79480aa081f194c67faa3123e6a9f89742c8ead2d4dc`.
The external archive matched UUID `593644CF-69CC-3ED0-A18D-851D2F25507F`.
The [symbol verifier](../../../tools/release/exact3-symbols.mjs) passed
on that archive. It also rejected a different binary and an archive with
the right UUID but no debug data in a separate Xcode fixture.

The temporary ad hoc copy of this build passed 133 scripted steps in
22 launches. The original unsigned files retained their hashes. The first
12 launches exercised anonymous recovery and the final 10 used local test
identities. The regular release sampler and the recovery driver ran
separately for this sample.

### Local repeatability

A fresh checkout of the same frontend revision completed the second
unsigned build in 583 seconds. The verifier compared the saved reports.
Both builds had the same toolchain, eight staged sources, file modes,
lengths and hashes for all five app files. Both used a private umask of
`077`. The comparison digest was
`f80ec952a043bc9a586f4ec0d36504c45332eebbdf38e1f14fe8bb822ba52f95`.
The external dSYM ZIP hashes differed. Only the first ZIP was separately
checked for the UUID and debug sections. The new sampler checks both on
future runs.

| Local sample  | Saved JSON SHA-256                                                 |
| ------------- | ------------------------------------------------------------------ |
| Resumed build | `8e4ed6414c45ffdf8646a86f2ab414d841d92939aee876b32d44b6f29d7c42e2` |
| Clean rebuild | `4a551ab6c7d3227e367a43ca439ec2003b3948d2e447a53e6670deb0b3050e76` |

Both used this Mac, the same local Exact checkout and the same compiler
tools. This establishes a local match across a resumed and a clean build.
The [Notes comparison](#two-clean-notes-builds) followed separately.
Independent runners, distribution and release approval remain open.

### Different temporary paths exposed a mismatch

On 28 December 2026 two full runs of
`todos-native:test-exact3-release-rollback` at `aa22764` each passed all
133 AppKit steps in 22 launches. The Go executable, cached restore binary,
anonymous and signed-in probe records, input modes, input contents, build
tools and four resources matched. **The two executables differed.** The
comparison correctly failed. Do not use that revision for promotion.

| Build directory length | Executable SHA-256                                                 | arm64 UUID                             |
| ---------------------- | ------------------------------------------------------------------ | -------------------------------------- |
| 73 bytes               | `45f825497290ca4466ccb82ad3f77140ad9d1b259699450468aceb5a5f18ab92` | `8F606E86-9F72-3A5C-86CE-EC9A8F01F018` |
| 64 bytes               | `3530cea669f103dd508a79480aa081f194c67faa3123e6a9f89742c8ead2d4dc` | `593644CF-69CC-3ED0-A18D-851D2F25507F` |

A separate Xcode experiment linked the same object file eight times
with the same timestamps. Four short paths produced identical stripped
executables. Four paths nine bytes longer also matched each other but
produced a different UUID and hash. Both sets used the same release
environment. A [real linker regression test](../../../tools/release/exact3-symbols.test.mjs)
now varies the parent path and input permissions. It compares all linked
bytes after the normal strip step. The final executable, UUID and embedded
linker signature all remain in the full app comparison.

### Two clean builds with rollback

At `03081bc`, two uncached runs of
`pnpm nx run todos-native:test-exact3-release-rollback --skipNxCache`
used separate empty staging directories on this Mac. The first used
a longer temporary parent and umask `077`. The second used a shorter
parent and umask `022`. Both used two Cargo workers. The staging
directories were 96 bytes long in both runs.

- All eight inputs, all five files inside the unsigned app and all file
  permissions matched. The executable retained its UUID and embedded
  linker signature. Each archive contained the expected arm64 symbols,
  debug information and line table.
- Each temporary ad hoc copy passed 55 anonymous steps in 12 launches and
  78 signed-in steps in 10 launches. Browser readback, lost-response retry,
  conflict handling, rollback and re-upgrade passed. Both copies preserved
  the original unsigned app. The Go and cached restore executable hashes
  and the ordered launch records matched across runs.
- The stricter caller mask originally changed permissions in the temporary
  test copy. The fix applies the compiler's mask while copying, restores
  the caller's mask and checks every file again before signing.

| Evidence              | Value                                                              |
| --------------------- | ------------------------------------------------------------------ |
| Frontend              | `03081bcb2db02c385e124deef07fc162aa4a3b30`                         |
| Build digest          | `156a99e8c5c303940bb45b87b3c37aec84c3b761528f674da67724dd613493f6` |
| Executable SHA-256    | `afb47695f8491ae8672060843ef5554a6108425f2df16cfdf5523314e91b815b` |
| arm64 UUID            | `F827EEAD-482F-32E0-B70A-3B1A6962C660`                             |
| First report SHA-256  | `6ea3d55b3b458cbbaf9f01755e15a699572363abb66e05fddaa5ad36387ccedf` |
| Repeat report SHA-256 | `c414adc138848c8c72d3a938d18d70d2f738fb51c0483b03fd1972c55ea90066` |

The local reports are in the ignored Todos target directory. To recheck
them on the original workstation, run the following from the frontend root.

```sh
revision=03081bcb2db02c385e124deef07fc162aa4a3b30
reports="apps/todos-native/target/exact3/reports/$revision"
node vx/tools/release/exact3-evidence.mjs todos "$revision" "$reports/rollback.json" "$reports/repeat.json"
```

These builds used one workstation and the same Exact checkout. Keep
independent runners, mobile verification, distribution signing, approved
performance budgets and rollout approval open.

### Two clean Notes builds

On 28 December 2026 two uncached runs on the same Apple silicon Mac
used different temporary parents, caller masks `077` and `022`, and two
Cargo workers. All eight inputs and five files inside the unsigned
bundle matched, including permissions, executable and UUID. Both
archives supplied the expected arm64 symbols and debug information.
The ZIP hashes differed. They are recorded separately from the unsigned
app digest. A separate export of the committed sources reproduced the eight inputs.
Each build passed all 73 AppKit steps in 12 launches. The ordered steps
and the cached restore executable hash matched across runs.

| Evidence              | Value                                                              |
| --------------------- | ------------------------------------------------------------------ |
| Frontend              | `ba7ef177598e3639a687f7ce11646233beeb1e7c`                         |
| Build digest          | `408a6bb8f11fe0cffb05022a8582884499e1ecc64cb1597b5203ddd84c499d3b` |
| Executable SHA-256    | `4269780617b8cffaaa5fdeecf334e069e877d218fb539e60dab0dbc03ad81c3a` |
| arm64 UUID            | `A08EABC8-9997-330A-8C0E-720DEE3912AC`                             |
| First report SHA-256  | `9db0e98adce2b1c4387d29a892915dee17fc245920ed094b77f63b5169c84d9d` |
| Repeat report SHA-256 | `42623b0b0c7c14af32dd3c9c584c91ac939f2997d939f99e6be0bb67b7259d4d` |

The two ignored reports can be rechecked on the original workstation.

```sh
revision=ba7ef177598e3639a687f7ce11646233beeb1e7c
reports="apps/notes-native/target/exact3/reports/$revision"
node vx/tools/release/exact3-evidence.mjs notes "$revision" \
  "$reports/rollback.json" "$reports/repeat.json"
```

Both samples used the same workstation and Exact checkout. Independent
runner verification, distribution signing and mobile rollback remain open.

## Repeated local builds on 31 December 2026

At `fbbe3428c0c0b0819ad08b382ce7b969d2e13c41`, each pilot built twice
in fresh directories on one Apple silicon Mac with Xcode 27.2, Bun 1.4.5,
Rust 1.100.1 and Exact `c4ad19469dad`. The verifier matched the unsigned
payloads and recovery results with distinct build IDs. Both runs used
the same clean source checkout. Independent hosted builds remain open.

| App   | Launches per build | Steps per build | Build SHA-256                                                      |
| ----- | -----------------: | --------------: | ------------------------------------------------------------------ |
| Todos |                 30 |             166 | `41994e9d22b923eedc3189876ceda08bc3ce22957146a23e8647a5efe3315fd6` |
| Notes |                 12 |              73 | `492dbfd0442eaa2f674f4416e9cbdec4d2442d5cd0a76f8e867ff60fb97af366` |

The first unsigned bundle for each product is under
`apps/<product>-native/target/exact3/reports/<commit>/retained`.
Use these SHA-256 values to verify the original `rollback.json` before
using either archive.

- Todos · `cfc5a5696c7b143bb3bfe30447b69415b95b0006256f5e97e83b4b20db212bec`
- Notes · `4d5912685d9e9d31933511dad4133f57cf08ddd8b6e14f061c97e99e429e248c`

Todos used [Go revision `bfcccf6`](../service-recovery.md). Both account
queues survived rollback, only their owners could replay them and the
browser saw one copy of the edit. Notes exercised read-only access, compact
editing, a legacy restore, a follow-up edit, trash and restore. The original unsigned
bundles stayed unchanged. Each launch used a disposable copy.

### Archived clients with the current Go service

At harness revision `0d3f6573`, the retained apps built at `cdaa956d`
passed 166 Todos steps and 73 Notes steps in 42 launches. The Todos
compatibility check used the [clean service](../service-recovery.md)
at `bfcccf6`. The separate 24-launch startup sample found median first-edit
probes of 241.3 ms for Todos and 285.8 ms for Notes. These are historical
client results. The current Contract inputs and workspace lockfile have
changed since that build.

### Recovery with Go `04cbfb0`

On 31 December 2026 the harness at `2d87412b` replayed both retained
`fbbe3428` apps. Todos had originally used Go `bfcccf6`. With the
[verified service](../service-recovery.md#local-evidence-on-31-december-2026)
at `04cbfb0`, all 166 steps passed across 30 AppKit launches. Both users
recovered their own pending edits across the SQLite rollback. An
unconfirmed operation retried under the original account appeared once
in the browser. Access denial, expiry and workspace switches kept the
other account's edits private.

Notes passed 73 steps across 12 launches. It preserved the original SQLite
source during legacy restore, kept the next edit and passed the trash and
restore checks. The original unsigned payloads retained both build digests
listed above. These 42 launches reused the archived builds.

| Report              | SHA-256                                                            |
| ------------------- | ------------------------------------------------------------------ |
| Todos compatibility | `8838c00210bf19f89f4ddc59f3f66765b828b0fe3ee3caf98726c3efbeee8454` |
| Notes replay        | `3d8c7067462152a706c0334f5bb89239631bdf230ea9ce287070bab28908c9f0` |

The [repeatable commands](#test-the-archived-client-against-a-newer-go-service)
require the matching archive, service and original restore clients.
Independent builds, signed installation and real-tenant sign-in need
separate evidence.
