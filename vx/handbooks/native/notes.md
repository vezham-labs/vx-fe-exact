# Notes on the web

The React app uses `@vx/notes`. See [Notes on Exact 3](./exact/notes.md) for the current Contract, preview and Mac checks.

## Verify Notes locally

```sh
pnpm nx run @vx/notes:test
pnpm nx run notes:build
pnpm nx run notes-e2e:e2e -- --project=chromium
```

### Offline editing in Edge

Run `pnpm nx run notes-e2e:e2e --skipNxCache` for the browser matrix.
The [offline test](../../../apps/notes-e2e/src/app.test.ts) waits for
pending editor assets before disconnecting. Edge classifies the favicon
and pinned-tab icon as `other`. Disconnecting during a fallback icon request
raised `ERR_INTERNET_DISCONNECTED` in five of twelve fresh Edge profiles.
Including those requests in the wait passed twelve fresh profiles on
29 December 2026. The console error assertions remain active. All 14 Notes
cases and 21 Todos cases then passed without retries on the developer Mac.

Notes now serves its own [install images](./web-release.md#check-local-install-images).
The editor test waits for downloads to finish. The separate install check
verifies their contents and the manifest launch.

The [offline restart check](./web-release.md#reopen-the-home-screen-offline)
closes the tab and stops the server before loading the manifest start URL
in a new tab. It creates a note, reloads offline and checks the saved
title. Run it alongside the editor test after a web build change.

## Measure the web client

Use a quiet developer Mac with Chromium installed for Playwright. This
uncached Nx target runs against a local production build. It uses disposable
browser contexts, synthetic IndexedDB data and an ephemeral loopback server.

```sh
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 pnpm nx run notes-e2e:measure-web --skipNxCache
```

Record the printed build digest, Chromium version, platform and four rows.
The first run uses 100 notes. The next three runs each use a fresh notebook
with 1,000 notes. Each run verifies the number of rendered rows, reaches the
end of the list in 60 scroll steps and checks that typed text survives.
The runner places the caret at the end of the complete text. The End key
alone can stop at a wrapped line. After measuring editor input it saves
offline, searches the notebook and checks the full IndexedDB record before
and after reloading with the network restored. The offline restart test
covers a separate service worker scenario.

| Metric                | Interpretation                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------- |
| `listReadyMs`         | Navigation to two animation frames after the first note enters the page                                         |
| `scrollFrameP95Ms`    | 95th percentile interval between animation frames during scrolling                                              |
| `inputP95Ms`          | 95th percentile time from each editor input event to the second animation frame                                 |
| `searchP95Ms`         | 95th percentile time from each of 20 search inputs to the second animation frame, with all notes still matching |
| `reopenedRevision`    | The one saved revision after reopening. Expect 101 for the warmup and 1,001 for the larger runs.                |
| `maxSampledJsHeapMiB` | Largest JavaScript heap sample during rendering, scrolling and typing, if available                             |

On 19 December 2026 the first three 1,000-note runs on arm64 macOS with
Chromium 158.0.8127.18 measured 845–999 ms for list readiness, 17 ms for
scroll frames, 30–35 ms for editor input and 51 MiB for the largest sampled
heap. The [release rehearsal](./rollout.md#local-web-release-rehearsal)
records the matching Notes build digest. These are local observations with
a warm browser and service workers disabled. The frame timings approximate
rendering. Measure cold starts, full process memory and native clients
separately before agreeing on release budgets.

### Compare two Notes web builds

Use a trusted production build from outside the workspace as the restore
client. The comparison and [recovery test](#rehearse-notes-recovery)
reject a missing path, a relative path and identical normalized payloads.

```sh
export NOTES_RESTORE_WEB="/absolute/path/to/previous/notes/.output/public"
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 \
  pnpm nx run notes-e2e:compare-web --skipNxCache
```

Check the two printed digests before interpreting the timings. After a
100-note warmup per client, the runner measures restore, current, current
and restore twice. Each of those eight runs uses a fresh 1,000-note
notebook. Group by `name` and take the median of each metric. Keep
the individual observations for comparison under load.

On 29 December 2026, Chromium 158.0.8127.18 on arm64 macOS measured the
[previous release rehearsal](./rollout.md#local-web-release-rehearsal)
against the [current hosted payload](./web-release.md#verified-hosted-comparison-on-29-december-2026).

| Notes build            | List ready | Editor input p95 | Scroll frame p95 | Largest sampled JS heap |
| ---------------------- | ---------: | ---------------: | ---------------: | ----------------------: |
| Restore `acbea00519eb` |   928.5 ms |          31.5 ms |            17 ms |                  52 MiB |
| Current `77174a6e276b` |     946 ms |          32.5 ms |            17 ms |                  52 MiB |

An earlier alternating run on the same digests measured 861 and 862.5 ms
to list readiness. The current client alone took 1,242–1,285 ms in the
first three runs. The timing spread exceeds the difference between clients.
Repeat on a quiet machine before choosing a performance budget. The heap
samples cover JavaScript only.

The [browser rollback](#rehearse-notes-recovery) also passed across
these two digests. The older client read the offline edit and pinned it.
The current client saw both changes at revision 3 without another write.
Opening a newer notebook format left the stored data intact.

### Search with a full notebook on 29 December 2026

At [`99bf1d71`](https://github.com/vezham-labs/vx-fe-exact/commit/99bf1d7181a7adfad97ccee3b88cdb685bb11551),
the [library](../../../apps/notes/src/pages/home/library.tsx) reuses
a note button while the note, selection, editor lock and action stay
the same. Filtering still uses the shared rules. The original and
revised sites each ran four times in alternating order with Chromium
158.0.8127.18 on arm64 macOS. The table gives medians of those runs.
Use the comparison command above with a saved copy of the previous site.

| Normalized site         | Search p95 | List ready | Editor input p95 | Scroll frame p95 | Largest sampled JS heap |
| ----------------------- | ---------: | ---------: | ---------------: | ---------------: | ----------------------: |
| Previous `c970f5e73e90` |  133.85 ms |   858.5 ms |            31 ms |            17 ms |                  53 MiB |
| Revised `99e1f26b7f9d`  |   21.15 ms |   857.5 ms |            32 ms |            17 ms |                  53 MiB |

The median search p95 fell 84.2% for a query that kept all 1,000
notes visible in the list. Each run also checked the title order, a
case-insensitive match in the new text, a smaller result set and an
empty result. Every notebook reopened at revision 1,001 with just the
requested edit. The measured interval excludes physical display latency.
Queries that remove or reinsert many rows have separate rendering costs.

The [browser suite](../../../apps/notes-e2e/src/app.test.ts) passed
28 cases across seven profiles, including selection after clearing a filter,
disabled rows during editing and updated titles after saving. The browser
rollback crossed the same two site digests. The previous client retained
the new offline edit and pinned the note. The revised client reopened
that revision without issuing a second write.

## Rehearse Notes recovery

Keep the verified previous web build outside the workspace. Set `NOTES_RESTORE_WEB` to that build's public directory.

```sh
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 \
  pnpm nx run notes-e2e:test-rollback-web --skipNxCache
```

Use a temporary browser profile with no external services. Confirm an edit and a pin survive switching between builds. The browser store stays on IndexedDB v1. Follow [Mac recovery](./exact/notes.md#how-recovery-works) for SQLite.
