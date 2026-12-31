# Measure the first web visit

Use a quiet Mac and a clean checkout. Follow the
[connected Todos setup](./connected-todos.md#reproduce-locally) to set
`EXACT3`, `CHROME` and `TODO_API_BIN`. The two production React builds and both
Exact 3 test sites must come from the same revision. Build them again
after changing the source. Build CRM as well for the workspace payload check.
Only Todos and Notes enter the timing sample. The measurement fingerprints the files
it finds. It cannot prove where already compiled files came from.

```sh
set -eu
V_IS_DEBUG=false NODE_ENV=production RAYON_NUM_THREADS=1 \
  pnpm nx run-many -t build -p notes,todos,crm --parallel=1 --skipNxCache
node vx/tools/native-kit/web-payload.mjs
pnpm nx run notes-native:test-exact3-web --skipNxCache
pnpm nx run todos-native:test-exact3-connected-web --skipNxCache
evidence=$(mktemp -d)
export VX_WEB_START_REPORT="$evidence/start.json"
pnpm nx run @vx:measure:web-start --skipNxCache
```

The [runner](../../../../vx/tools/release/web-start.mjs) starts the loopback sites and
a disposable Go API before timing. It rotates the four clients through
all starting positions, opening one headless Chrome process at a time.
Each process uses a fresh profile, an empty browser store, a 1366 × 850
viewport and a direct navigation. Only requests to that test origin
are allowed. Service workers are blocked. Chrome and the OS may still
benefit from a warm filesystem cache.

- Paint and control times start at navigation. Paint is first contentful
  paint. Control time ends at the first animation frame with a visible
  enabled **New note** or **Alice · North** action.
- Launch and editor times start immediately before Playwright launches
  Chrome. Launch time includes browser setup and the wait for that
  control. Editor time includes clicking it and waiting for the correct
  empty, editable field. Todos also checks the signed-in workspace.
- Each run types 20 characters and checks every edit. The input number
  is the p95 from the input event to the second animation frame.
  The runner samples the sum of Chrome process RSS after typing.
  Shared pages may be counted more than once. This is a single sample,
  so it cannot establish peak memory.

Keep the JSON outside Git. Use a new absolute report path each time.
Check `source.clean`, both revisions, the payload digests, Go executable
hash and Chrome version. The [checks](../../../../vx/tools/release/web-start-metrics.mjs)
reject incomplete rotations, repeated browser PIDs, redirects, service
worker responses and main documents with no network transfer. The runner
also rejects changes to its build inputs during the run.

## Repeat builds after a remount

Exact finds a static site's build receipt using the filesystem device
number and the output directory's inode. After a remount the same
directory can have a new device number. Exact then refuses to replace
an occupied directory because it cannot match the receipt.

The local Notes and connected Todos builders and this measurement
use [the same output selector](../../../../vx/tools/native-kit/exact3-stage.mjs).
It selects `dist-<device number in hex>` inside each staged web project.
Run both Nx web tests above after a remount before starting measurements.
Existing sites and receipts stay in place. If the selected directory
contains unrelated files, Exact still stops. Release rehearsals continue
to use a new private directory for each run.

On 29 December 2026 two uncached runs passed the same 25 web checks across
connected Todos, standalone Todos and Notes. The five connected Todos
files and six Notes files matched their respective previous site manifests.
Both original directories stayed unchanged. This checks local repeat
builds on one Mac. Independent release builds require separate evidence.

## First visits on 28 December 2026

At `d3696918`, Chrome 159.0.8154.113 completed 16 fresh launches. All four
clients accepted all 20 characters on every run. The Go fixture
received no task mutations. The table shows the median of four runs
per client. All times are in milliseconds. RSS is in MiB.

| Client        | Paint | Control | Launch | Editor | Input p95 | RSS |
| ------------- | ----: | ------: | -----: | -----: | --------: | --: |
| Todos React   |   168 |   784.5 |   2116 |   2256 |      27.6 | 709 |
| Todos Exact 3 |   182 |   169.5 |   1719 |   1938 |      27.4 | 673 |
| Notes React   |   178 |   816.8 |   2318 |   2528 |      25.3 | 719 |
| Notes Exact 3 |   162 |   204.5 |   1856 |   2114 |      26.7 | 683 |

Both React production builds and the Exact 3 browser fixtures were
prepared at `52385c4d`. The intervening changes affected measurement
tools and audit configuration only. The local report SHA-256 was
`e1a357ebe50bca659d216ae00d9e618b407d58fabf6234ebc14a42494fc00fb1`.

These measurements cover the browser on loopback and include automation
overhead. Four runs per client cannot establish a startup percentile or
a release budget. A control can satisfy the DOM checks before
Chrome paints the frame. Use editor time to include the interaction.
Repeat under controlled load on representative
hardware before using the results to decide on rollout. For populated
stores and offline catch-up, use the [Todos](./measure-todos.md)
and [Notes](./measure-notes.md) workloads.

### First visits after the Notes search change

On 29 December 2026 a clean checkout of [`99bf1d71`](https://github.com/vezham-labs/vx-fe-exact/commit/99bf1d7181a7adfad97ccee3b88cdb685bb11551)
built both React sites and the two Exact 3 web clients. The offline
install skipped lifecycle scripts. The local HeroUI Pro package supplied
the missing CSS after its manifest and distribution hashes matched the
[hosted comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52459976016).
Both local React sites matched both hosted normalized payloads.

Chrome 159.0.8154.113 accepted all 320 characters across 16 fresh
processes. The Go fixture at `436aef2` used local identities and received
no task mutations during these measurements. Each row gives medians of
four runs. Times are milliseconds. RSS is one sample per run in MiB.

| Client        | Paint | Control | Launch | Editor | Input p95 | RSS |
| ------------- | ----: | ------: | -----: | -----: | --------: | --: |
| Todos React   |    84 |   656.8 |   1313 |   1450 |      28.3 | 706 |
| Todos Exact 3 |   128 |   105.7 |    869 |   1036 |      28.7 | 671 |
| Notes React   |    78 |   665.3 |   1323 |   1447 |      28.4 | 720 |
| Notes Exact 3 |    92 |   101.1 |    924 |    987 |      28.8 | 682 |

The startup report SHA-256 is
`81c2a0076d6bef45d4bcfdb94a1bedc5871a3546aea220c8f06ee879d1d0c393`.
The [large notebook search](../notes.md#search-with-a-full-notebook-on-29-december-2026)
used a different data set, action and browser version. Keep those figures
separate. The production site and the Exact 3 browser test view also
serve different interfaces.

## First visits after the workspace access change

At `918fe437` the two local React builds and both Exact 3 web test sites
were rebuilt on the same Mac. The React pages matched both [hosted
reports](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581650402)
after timestamp normalization. All 32 automated accessibility states matched
those same pages. The comparison covers the React products only.

Chrome 159.0.8154.113 opened 16 fresh profiles in four rotations. Each
editor accepted all 20 edits. Todos used disposable local identities and
Go `1e56b85`. No write reached the task API. Each figure is the median of
four runs in milliseconds, except the final Chrome RSS sample in MiB.

| Client        | Paint | Control | Launch | Editor | Input p95 |   RSS |
| ------------- | ----: | ------: | -----: | -----: | --------: | ----: |
| Todos React   |   156 |   769.7 |   1853 |   1984 |     28.00 | 688.8 |
| Todos Exact 3 |   130 |   119.7 |   1016 |   1196 |     28.15 | 668.4 |
| Notes React   |   156 |   791.1 |   1886 |   2009 |     27.90 | 659.6 |
| Notes Exact 3 |   166 |   194.8 |   1168 |   1317 |     28.15 | 637.4 |

The editor measurement includes browser startup. These loopback tests
exclude service workers, production authentication and network latency.
The first visit report SHA-256 is
`eeee6cb7ad907156cdf2c0b75ec3294daf0b378bef41d145172c5e073d238efe`.
