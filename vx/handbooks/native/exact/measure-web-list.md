# Typing and sync in the connected React list

Use the production Todos route with 1,000 tasks and a disposable Go workspace.
This measures the React product. The [Exact 3 list check](./measure-todos.md)
exercises the Contract renderer separately.

## Repeat the measurement

Start at a clean frontend checkout on an idle Mac. Use the
[connected setup](./connected-todos.md#reproduce-locally) for the pinned tools,
`CHROME` and `TODO_API_BIN`. The Nx target builds Todos before opening Chrome.

```sh
set -eu
evidence=$(mktemp -d)
export VX_WEB_LIST_REPORT="$evidence/todos-list.json"
V_IS_DEBUG=false NODE_ENV=production RAYON_NUM_THREADS=1 \
  pnpm nx run @vx:measure:web-list --skipNxCache --output-style=stream
```

The [runner](../../../tools/acceptance/web-list.mjs) requires a new absolute report
path. It records the Git revision, checkout state, web digests and API digest.
Keep the report private. Repeat with a fresh destination after changing either
binary. Check the fingerprints before comparing results.

Each of three new Chrome processes gets its own profile and database. The
runner seeds 999 tasks, signs in as Alice in North, then adds one offline.
Go accepts the last write and the test server drops its reply. A retry must
use the same operation ID. The browser must finish with an empty queue and
1,000 titles in order. The test matches each browser row to the SQLite row,
change log and operation receipt before and after measuring the editor.

| Metric       | Interval in each process                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| Initial sync | From the sign-in action until the 999 tasks appear with the status **Up to date**.                             |
| Recovery     | From reconnecting until **Up to date** after retrying the lost reply.                                          |
| Typing p95   | From each of 20 input events to the second animation frame. Every intermediate value must match.               |
| Scroll p95   | Time between animation frames during 60 forward scroll steps ending at the last task.                          |
| Sampled RSS  | Largest of four sums of resident memory across the Chrome process tree. Shared pages may count more than once. |

Report the median of three runs for each column. These measurements use
headless Chrome at 1366 × 850 with service workers disabled, local accounts
and a loopback API. Physical presentation latency, absolute peak memory and
production network timing require separate measurements.

## Results on 29 December 2026

Typing in the new task field used to rerender the 1,000 rows. The
[editor](../../../../apps/todos/src/pages/connected/task-list.tsx)
now reuses the list for the same snapshot. The [task controls](../../../../apps/todos/src/pages/connected/task-rows.tsx)
refresh when the snapshot, actions or edit lock changes.

The original site came from `7cc53585` and the revised site from `57587e53`.
Each row below summarizes three fresh Chrome 159.0.8154.113 processes.
The first six runs measured one build at a time. The repeat used the same
measurement code for both frozen sites in the order old, new, new, old,
old, new. The rebuilt original matched its earlier normalized digest.

| Batch       | Build    | Typing p95 | Scroll p95 | Initial sync | Recovery | Sampled RSS |
| ----------- | -------- | ---------: | ---------: | -----------: | -------: | ----------: |
| First       | Original |   453.6 ms |    50.2 ms |       922 ms | 1,895 ms |   1,196 MiB |
| First       | Revised  |    33.7 ms |    50.0 ms |     1,184 ms | 2,590 ms |   1,082 MiB |
| Alternating | Original |   359.9 ms |    66.7 ms |     1,037 ms | 2,164 ms |   1,222 MiB |
| Alternating | Revised  |    32.2 ms |    50.0 ms |       907 ms | 2,157 ms |   1,062 MiB |

Typing improved in both comparisons. Initial sync and recovery were slower
in the first batch and the slowdown did not repeat. All 12 runs recovered
the offline change once and verified all 1,000 receipts. Use these small
samples to investigate regressions. The team still needs to agree on
performance limits.

## Recovery and build identity

Only the rollback test changed between the measurement and
[the independent web builds](../web-release.md#verified-hosted-comparison-on-29-december-2026)
at `7f248361`. The normalized Todos digest matched the measured candidate.
[Hosted QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52383338324)
passed all seven checks. Locally, 13 connected browser scenarios and
134 release tests passed. The
[two rollback targets](../connected-todos.md#rehearse-a-web-rollback)
ran with service workers enabled.

- The restore client at `edfbce6f` seeded IndexedDB v1. The candidate upgraded
  to v2 without losing the old tab's draft. An unsent edit survived an offline
  reload. The restore client retried the same ID after losing a reply and Go
  recorded the write once.
- A blocked upgrade, scope mismatch, missing index and future schema each
  left the pending edit unchanged and sent no mutations. The test now checks
  the page module, controlling worker and cached version even on the storage
  error screen, where no editor is available.
- With the [workspace restore client](../connected-todos.md#rehearse-a-browser-account-rollback)
  at `7cc53585`, the pending edit stayed private across account and workspace
  changes. Reopening the new client after recovery sent no further write.
