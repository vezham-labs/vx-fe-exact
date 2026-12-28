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
