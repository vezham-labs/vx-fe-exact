# Measure the first edit on macOS

Start from a clean checkout on a quiet Mac. Follow the [Todos setup](./connected-todos.md#reproduce-locally)
and [Notes setup](./notes.md#reproduce-the-checks) to build the two Exact 3
development apps. Keep `EXACT3` and `TODO_API_BIN` set. Run this command
from the repository root with the same Node and pnpm versions.

```sh
set -eu
reports=$(mktemp -d)
VX_MAC_START_REPORT="$reports/start.json" pnpm nx run @vx:measure:mac-start --skipNxCache
```

The [runner](../../../../vx/tools/release/mac-start.mjs) reads the existing
development bundles. It compares each staged source with a fresh copy,
checks the plan against the build receipt and verifies both app IDs and
signatures. For a separate Todos build, set `VX_TODOS_MAC_STAGE` to its
absolute staging directory containing `build.json`, the staged sources
and `.exact`. Keep the output outside Git. The runner refuses to overwrite
a report. Check `source.clean` and the revisions, app hashes and API hash
in the report. Matching staged files alone cannot establish the origin of
an existing binary. Rebuild after changing any app input.

## What the runner measures

Each round starts both apps in turn and alternates which runs first. Each
process has a new home. Notes starts with no notebook. Todos starts with
an empty, migrated SQLite store and signs in to Alice’s North workspace
using the loopback fixture. The local server starts before timing.
No edits are submitted. Filesystem and framework caches can stay warm.

- **Frame** comes from the Exact host’s first frame timestamp relative to
  process start. The runner checks that the timestamp has settled.
- **Control**, **editor** and **first edit** start immediately before
  launching the process through `/usr/bin/time`. The runner checks that
  the action intersects the window, presses it, checks the editor bounds
  and waits for the first typed value in the host view. These times include
  the control connection, test commands and polling. Todos also includes
  local sign-in.
- **Input p95** covers 20 successive text replacements and confirmation of
  each value in the host view. **Peak RSS** comes from the process resource
  report after exit. The [checks](../../../../vx/tools/release/mac-start-metrics.mjs)
  require all eight launches and every edit.

## Development results on 28 December 2026

At `e8397d25`, all 160 edits passed. The table shows the median of four
launches per app and the observed first-edit range. Durations are in
milliseconds. The last column is in MiB.

| App   | Frame | Control | Editor | First edit | First edit range | Input p95 | Peak RSS |
| ----- | ----: | ------: | -----: | ---------: | ---------------: | --------: | -------: |
| Todos |   231 |     291 |    322 |        328 |          309–389 |      1.60 |     68.5 |
| Notes |   257 |     319 |    360 |        402 |         350–1215 |      3.45 |    101.9 |

Report SHA-256 was `a9884506d1469b69ca330321e1569549ecbed50d94172d914e1d075de49aac07`.
An earlier staged Todos app failed the source check before launch.
The measured run used a freshly staged Todos build. Its TypeScript
changed while the render plan digest stayed the same. Check both staged
inputs and complete bundle hashes when repeating the measurement.

These samples describe background AppKit processes under development
control. They do not establish physical key-to-display latency, a cold
OS cache, optimized performance or a release budget. The
[web measurements](./measure-web-start.md) use different clocks and
include browser animation frames.

## Optimized startup on 28 December 2026

Run the two archived apps with the [rollback tooling](./mac-release.md#replay-a-local-rollback-without-compiling).
Set `EXACT3`, `RUSTUP_TOOLCHAIN`, `TODO_API_BIN`, `TODO_RESTORE_MAC`
and `NOTES_MAC_APP` as for a replay. Use the original Go executable
and the matching previous clients. Select two absolute archive paths
and their separately recorded report digests. This example uses the
[reviewed archives](./mac-release.md#current-notes-header-and-both-optimized-mac-replays)
on the development Mac.

```sh
set -eu
todos=106f0d332846e4262ee3507bbbd055eb721a86f8
notes=69a18011d21b46b246b9294dc86d79c3e87aa821
export VX_TODOS_MAC_ARCHIVE="$PWD/apps/todos-native/target/exact3/reports/$todos/retained"
export VX_NOTES_MAC_ARCHIVE="$PWD/apps/notes-native/target/exact3/reports/$notes/retained"
export VX_TODOS_MAC_ARCHIVE_SHA256=0cb7b524a2f42475514520bed7be807c799e6975618e0ff80428ce1fd06746b5
export VX_NOTES_MAC_ARCHIVE_SHA256=00d64a1f0a64cb560afcd7874a10e027391d3cf9a74ab1839f546eca37b4b6cc
reports=$(mktemp -d)
VX_MAC_START_REPORT="$reports/optimized.json" pnpm nx run @vx:measure:mac-start-release --skipNxCache
```

The [archive checks](../../../../vx/tools/release/exact3-mac-inputs.mjs)
verify both toolchains, inputs, unsigned payloads and fixtures. The runner
signs temporary local copies and checks the original files again after
the run. It starts a disposable Go service before timing. No task reaches
the mutation endpoint. The reports preserve the original build IDs.

The release host omits the development control socket. The
[release probe](../../../../vx/tools/release/mac-start-probe.mjs) times each
process until the host publishes its JSON report, with a 2 ms polling
interval. The check verifies the visible text and rejects missed or
timed-out actions. A separate process measures each of three checkpoints.

- **Control** waits for a new note or the Alice workspace picker.
- **First edit** opens the editor, types one character and verifies it.
  Todos also selects Alice’s North workspace.
- **Series** types 20 successive prefixes and checks the complete draft.
  Peak RSS comes from `/usr/bin/time` for that process. The report also
  records host dispatch timing for the script, including the initial press.

At `94a27864` all 24 launches passed on one Apple silicon Mac. Each
number is a median across four runs, except the range. The apps alternated
which ran first. All durations are milliseconds. RSS is in MiB.

| Product | Control | First edit | First edit range | Series | Series peak RSS |
| ------- | ------: | ---------: | ---------------: | -----: | --------------: |
| Todos   |   160.2 |      170.4 |      165.3–196.4 |  222.4 |            63.7 |
| Notes   |   156.4 |      198.2 |      190.2–544.8 |  251.6 |            96.1 |

The Notes outlier came from the first round. Report SHA-256 was
`b77413b64f370c006323e8e93ddb6006acdde4ff1a08573d80347186aebbe23b`.
These intervals include launch, the test commands and probe publication.
The development test uses different timing boundaries. Measure physical
input through display separately before agreeing on a release budget.

### Repeat after isolating the rollback site

At `b5f8b3a7` the original development test accepted all 160 edits
across eight launches. The default Todos staging directory had two stale
inputs. The test used a freshly staged development app on the same Mac.

A second optimized run passed all 24 launches against the same archives.

| Product | Control | First edit | First edit range | Series | Series peak RSS |
| ------- | ------: | ---------: | ---------------: | -----: | --------------: |
| Todos   |   214.7 |      225.9 |      201.8–235.7 |  284.4 |            63.4 |
| Notes   |   187.7 |      275.0 |      244.5–400.6 |  367.4 |            96.2 |

The second report SHA-256 was
`46b1da5eda6c5b0c71d66f1d040769c7fc3da075a6ef5a263f035e93c11c9668`.
The second run immediately followed the development run. The difference
between runs warrants an idle-host baseline before setting thresholds.

### Repeat at the Notes search revision

On 29 December 2026, a clean checkout of `99bf1d71` verified the
[archived apps from `cdaa956d`](./mac-release.md#fresh-builds-and-archive-replays-on-29-december-2026)
against the staged inputs and the loopback Go fixture at `436aef2`.
Use the paths and original report hashes from that table in the release
command above. Both apps passed all 239 rollback steps over 42 launches.
The extra 24 startup launches used separate homes and temporary app copies.

| App   | Control | First edit | 20 edits | Median peak RSS for 20 edits |
| ----- | ------: | ---------: | -------: | ---------------------------: |
| Todos |  214 ms |     243 ms |   292 ms |                     63.6 MiB |
| Notes |  225 ms |     290 ms |   343 ms |                     96.4 MiB |

Each time is the median of four launches for that checkpoint. The startup
report SHA-256 is `356286d31421978104f678453f4a421ded83d0ff8ac95ab30874d89659c96d9a`.
The replay report hashes are
`dc6960990f7b214ebb48dad9481fc44050fddc6bf63355bf798f854b1442d620`
for Todos and `f563e8e1c8ba9cc177c61d3db5860513bfa2feba89aa6c1d5c06e490e4b03410`
for Notes. These results cover one Mac and the already compiled apps.
Independent Mac builds and physical input timing remain separate checks.

## Measure an archived app with a newer Go service

The original startup target requires the archived Go binary. For a newer
service, first [rehearse the full recovery sequence](./mac-release.md#test-the-archived-client-against-a-newer-go-service).
Keep that report and its independently recorded SHA-256. The following
example uses the `cdaa956d` archives from the [local rollback](./mac-release.md#fresh-builds-and-archive-replays-on-29-december-2026).
Run from a clean checkout and keep the original restore clients in
`TODO_RESTORE_MAC` and `NOTES_MAC_APP`. Set `EXACT3` and `RUSTUP_TOOLCHAIN`
as for the replay. Set `CANDIDATE_GO` to the tested executable.

```sh
set -eu
rev=cdaa956df3282d269ae7cfe7d4aac98f2f7bc970
export VX_TODOS_MAC_ARCHIVE="$PWD/apps/todos-native/target/exact3/reports/$rev/retained"
export VX_NOTES_MAC_ARCHIVE="$PWD/apps/notes-native/target/exact3/reports/$rev/retained"
export VX_TODOS_MAC_ARCHIVE_SHA256=47a36591e0452fe6ff3abb6db4c1d1491e75d4d113d4f31bf4decc380ef83546
export VX_NOTES_MAC_ARCHIVE_SHA256=1352f3b073537acb1884aa8a9dff0a72811a322335eba852647d5b1db73fdce8
export TODO_PREVIOUS_API_BIN="$PWD/apps/todos-native/target/exact3/tools/todo-api"
export TODO_API_BIN="${CANDIDATE_GO:?Set the path of the verified Go executable}"
export VX_MAC_API_REPORT="$PWD/dist/release/467efd15d9f51768b93d2b6024b48b3485aa8f54/workspace-review/todos-current.json"
export VX_MAC_API_REPORT_SHA256=1ba7fcf1b14cc66591ab7d291c89795068d926a8f6a4bd4b58a63dfd8e9f00c1
VX_MAC_START_REPORT="$(mktemp -d)/startup.json" \
  pnpm nx run @vx:measure:mac-start-current-api --skipNxCache
```

For a different recovery run, use its original report path and trusted
digest. The [verifier](../../../tools/release/exact3-archive.mjs) matches
the archive, build ID, original server, candidate server and every recovery
step. It repeats the checks after timing. The measurement retains the
Go hash in `source.api` and records the compatibility report hash and
verification revision under `source.todos.compatibility`.

### Local results with Go `1e56b85`

At `ed161a21`, two runs used the same verified inputs and 48 separate
launches. Both unsigned apps stayed unchanged. A wrong report digest
and a candidate identical to the original server each stopped before
launch. The original target still refused the newer service.

The table gives median times in milliseconds and peak RSS in MiB. Each
checkpoint uses four independent launches. The 20-edit series uses a
separate process from the one-edit test, so the times need not increase
from left to right.

| Run    | App   | Control | First edit | First edit range | 20 edits | Series peak RSS |
| ------ | ----- | ------: | ---------: | ---------------: | -------: | --------------: |
| First  | Todos |   367.8 |      365.6 |          267–578 |    329.2 |            64.0 |
| First  | Notes |   321.5 |      527.1 |         331–1129 |    404.3 |            96.7 |
| Repeat | Todos |   227.5 |      256.4 |          254–291 |    314.0 |            64.1 |
| Repeat | Notes |   236.4 |      324.9 |          300–788 |    371.9 |            96.7 |

Keep both observations. This shared Mac had variable load. The timings
include app startup and the test commands. Measure on representative
hardware before setting budgets. Neither run tests a deployed API.

| Report | SHA-256                                                            |
| ------ | ------------------------------------------------------------------ |
| First  | `b2d00a1ec8f822af705a5f679fcca450f414f25aace3ae81cc70f232d0f13b05` |
| Repeat | `18054be05692206b1bcde8fdca8e0a35660b19526a7e5985ad943d4823def459` |
