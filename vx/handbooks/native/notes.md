# Vezham Notes

**Exact 2 reference.** For current setup, see [Notes on Exact 3](./exact/notes.md) and [the paired generator](./exact/generator.md).

Notes is the v0.8 reference for starting a paired product. The web client
uses React and local CSS. The native client uses Exact Contract and the
shared Vezham controls. Both pass edits to the same TypeScript rules.

| Owner        | Location                                                | Responsibility                                                                 |
| ------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Web          | `apps/notes`                                            | Browser editor, Markdown preview, IndexedDB and tab refresh                    |
| Native       | `apps/notes-native`                                     | Contract editor, Markdown preview, SQLite and the disposable preview adapter   |
| Product      | `packages/vx/products/notes`                            | Private `@vx/notes` rules for edits, versions, folders, search, pins and Trash |
| UI           | `packages/vx/react`, `packages/vx/native`               | Local icon action and Contract controls                                        |
| Verification | `apps/notes-e2e`, `apps/notes-native/app.test.contract` | Browser scenarios and native behavior                                          |

For the separate [Exact 3 compatibility check](./exact/notes.md), run the
local web and macOS targets under `notes-native`. Keep the generator,
standalone mobile clients and Native Go preview kits on the pinned baseline.

## Start the next product

Use Node 24, the pinned pnpm, Bun and Exact versions and the
[linked Vx Native CLI](./internal-preview.md#connect-the-unpublished-cli).
The paired generator lives in `vx-fe-cli`. Use CLI revision
`696a090` or later with `--no-exact3` until a reviewed package version is available. This includes the
paired generator and isolates type declarations from public web assets.
It also keeps the product ID out of the generated Playwright environment
so a nested preview reads the app's own ID. The generated clients run
without a globally installed CLI.

From the frontend workspace, choose a new project key. Run a dry run first.

```sh
pnpm nx g @vx-cli/native:app journal --no-exact3 --withWeb --displayName="Vezham Journal" --no-interactive --dry-run
pnpm nx g @vx-cli/native:app journal --no-exact3 --withWeb --displayName="Vezham Journal" --no-interactive
pnpm install
pnpm nx run @vx/journal:test
pnpm nx run journal-native:check-native
```

The CLI delegates the React and Playwright templates to `@vx-cli/react` and
calls the pinned `exact new` for native. It wires project references, a private
product package, tests and the Native Go preview targets in one Nx tree.
Omit `--withWeb` when the web app already exists. Existing product rules stay
intact. Choose unused preview ports and replace the sample screens and tests.
For Notes we set the web preview port to 8086 so it can run alongside Todos.

### Verify the paired generator

Run `pnpm nx run native-go:exact2-test-paired-generator --skipNxCache` with the
linked CLI. It creates a disposable nested project, checks the React
dependency and Playwright project, confirms all five Native Go targets,
type-checks the Exact app and runs the generated shared Vitest test.
It repeats registration and verifies that regeneration cannot replace
product edits. The fixture uses the workspace lockfile and installed tools.
No simulator is needed. This passed alongside all eight CLI tests on
23 December 2026.

## Verify Notes locally

```sh
pnpm nx run @vx/notes:test
pnpm nx run notes:build
pnpm nx run notes-e2e:e2e -- --project=chromium
pnpm nx run notes-native:exact2-check-native
pnpm nx run notes-native:exact2-test-mac
pnpm nx run notes-native:exact2-test-live-mac
```

The last command needs a prepared Native Go macOS host. It checks a draft
across a Contract reload, a TypeScript update and a return to the original
sources. It also checks narrow and wide layouts around the 620-point split.
The standalone suite runs in Exact's disposable test storage.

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

## Measure the macOS client

On Apple silicon, use Node 24, a trusted development build of Vezham Notes
and the matching Exact compiler from the pinned checkout. Set both inputs
to absolute paths. The target verifies the host signature, bundle ID and
SQLite grant, then compiles the current Contract and TypeScript into a
temporary plan for that host. It leaves the installed binary unchanged.

```sh
export NOTES_MAC_APP="/path/to/Vezham Notes.app"
export NOTES_MAC_BAKER="/path/to/host-dev/exact-js-bake"
pnpm nx run notes-native:exact2-measure-mac --skipNxCache
```

Retain the first JSON line with the OS and SHA-256 digests of the executable,
compiler, plan and data module. Each subsequent line represents a fresh
process and a disposable SQLite notebook. The first run uses 100 notes
to warm the system. Each of the next three uses 1,000. The driver checks
the count, the mounted rows at both ends of the list, the edited text and
the saved revision and body after the process exits.

### Local results on 20 December 2026

The view in `4f5307a` mounts rows near the viewport. The count and folder
filters remain accessible above the list. The Exact suite passed 58 steps
and 19 assertions, including delete and restore. Native Go on macOS passed
four live revisions and six width checks. Both used existing development
hosts and freshly compiled payloads. Two benchmark passes used the same
host and payload digests. The second also checked the distance acknowledged
by AppKit for every jump.

| Measurement                    | Six 1,000-note runs |
| ------------------------------ | ------------------- |
| Process launch to settled data | 643–887 ms          |
| Mounted rows at start and end  | 11 and 15           |
| Wheel event round trip, p95    | 272–390 ms          |
| Editor update round trip, p95  | 4–6 ms              |
| Save through settled data      | 126–140 ms          |
| Peak process RSS               | 172–183 MiB         |

Darwin 27.2.0 ran the signed development host `cf9410ae0841`, compiler
`5c712debe4e1`, plan `a9f10c1ccdcf` and module `0883625714aa` (digest prefixes).
The driver sends 20 large AppKit wheel movements and one final movement to
cover changes in estimated row heights. Each editor command replaces the
field with the accumulated text. These timings include agent communication.
Measure frame times, cold launch, keyboard-to-display latency and mobile
memory separately before agreeing on release budgets.

## Rehearse Notes recovery

Use the two trusted web outputs and the existing signed development Mac
app with its earlier embedded payload. Keep the old public directory outside the
workspace so a web build cannot replace it. Set `NOTES_MAC_APP` and
`NOTES_MAC_BAKER` as in the [Mac measurement](#measure-the-macos-client).
For the live check, supply a matching cached compiler from the pinned
Exact checkout. With `VX_LAB_BAKER` set, that check skips Cargo entirely.

```sh
export NOTES_RESTORE_WEB="/absolute/path/to/previous/notes/.output/public"
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 \
  pnpm nx run notes-e2e:test-rollback-web --skipNxCache
pnpm nx run notes-native:exact2-test-rollback-mac --skipNxCache
VX_LAB_BAKER="/absolute/path/to/exact/target/host-dev/build/exact-js-bake-tool/<hash>/out/build_script_build" \
  pnpm nx run notes-native:exact2-test-live-mac --skipNxCache
```

Both checks create one note in the older client, edit it in the current
client, reopen and pin it in the older client, then confirm the pin and
edit in the current client. Expect a single note at revision 3. Never point
the tests at a user profile. The browser uses one temporary origin and
blocks external requests. Each Mac scenario uses a separate test home.

The web database stays on IndexedDB v1. SQLite v1 adds a generated revision
column in one transaction and keeps the original `id` and `body` writable.
The current client checks the revision again when it writes. A failed write
keeps the draft open. Stop if the database is unreadable or a newer version
has been written. Do not erase the store or open unsupported formats with an
older client. Use the last compatible release with the data intact.

### Recovery results on 23 December 2026

The full Playwright run passed 14 cases across Chromium, Firefox, WebKit,
Microsoft Edge, Google Chrome, Mobile Chrome and Mobile Safari. The final
two profiles emulate mobile browsers. Neither exercises a native renderer.
The six Notes unit tests and 55 Native Go host tests also passed.

| Client           |      Checks | Evidence                                                                                                                                                                                               |
| ---------------- | ----------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chromium 158     |           5 | Web payload `92e5523c5e8f` and candidate `8ef3d0313139` preserved the offline edit. The candidate refused a newer notebook format.                                                                     |
| Standalone macOS |           8 | Host `cf9410ae0841`, plan `0973fe82b0f9`, module `bf6fe5e4a312`. The embedded module reopened SQLite v1. The candidate preserved a draft on a skipped write and left three incompatible stores intact. |
| Native Go macOS  | 4 revisions | Host `8804f40f4336` preserved the draft and saved through six width checks, including 619 and 620 points.                                                                                              |

Digests are SHA-256 prefixes. Web digests use the normalized public files.
These checks used local artifacts. A release still needs a separate binary
restore with approved build IDs and simulator results.

Three 1,000-note runs with each candidate gave the following ranges. The Mac
measurements overlapped local QA and include the SQLite upgrade. Rerun with
an idle machine to set a budget. The [earlier Mac baseline](#local-results-on-20-december-2026)
used a different data module and cannot isolate the cost of migration.

| Local measure | Chromium                  | macOS                            |
| ------------- | ------------------------- | -------------------------------- |
| List ready    | 864–879 ms                | 3,328–4,084 ms                   |
| Scroll, p95   | 17 ms per frame           | 827–869 ms per wheel command     |
| Editor, p95   | 32–34 ms                  | 9–22 ms                          |
| Memory        | 51–52 MiB sampled JS heap | 146–161 MiB peak resident memory |

Mac saves settled in 391–487 ms during concurrent QA. Three more runs
with the same payload and no other workspace jobs reached the list in
684–718 ms. The wheel command p95 was 278–682 ms, editor p95 was 6–12 ms,
saves took 135–170 ms and peak resident memory was 173–181 MiB.
All runs checked the saved note after process exit. Browser frame times
and Mac agent round trips measure different events. Review each against
its own baseline.

## Verify standalone mobile storage

For Exact 3, see the [hosted recovery totals](./exact/mobile-lab.md#hosted-recovery-totals).
All 20 Notes recovery launches and the additional Duo fold run passed
on 28 December 2026. The older steps below describe the frozen Exact 2
baseline. Keep that baseline on hold.

Use the [Mac rehearsal](./ios-builds.md#rehearse-both-suites-on-macos)
to check the product Contract before requesting builds. On 23 December
2026 the full Notes suite passed twice on macOS. It verifies search,
folder filters, pinning, trash and restore. After the process restarts,
two saved notes must remain, with the edited body and one pinned note.

When the reviewed source is on `timeline`, request the
[iOS simulator kit](./ios-builds.md) and [Android lab kit](./android.md#run-standalone-apps-on-the-mini)
from GitHub Actions. Use the dedicated iPhone, iPad, Duo and Android
targets on `vezham-lab-mini`. Save one standalone report per target with
the exact commit, build run and artifact digest. The older kits remain unverified.
Keep the live reports below separate. Live previews intentionally start
with empty state, so they cannot prove SQLite recovery.

## Check the simulator lab

Use the [prepared lab workflow](./internal-preview.md#daily-previews-on-vezham-lab-mini).
Sync the reviewed runner scripts to the lab Mac before testing a new probe.
Keep the existing pinned Native Go kits and dedicated simulator assignments.
Enable `VX_LAB_TEXT_SIZE=1` on the mini before starting standby. Start
the iPad at a standard text size and include the [dedicated Duo](./internal-preview.md#optional-duo-preview)
in both kit files. Run one command at a time on the developer Mac.
Save each report from the path printed after `Verified`.

```sh
VX_LAB_VERIFY=1 pnpm nx run notes-native:exact2-preview:iphone
VX_LAB_VERIFY=1 pnpm nx run notes-native:exact2-preview:ipad
VX_LAB_VERIFY=1 pnpm nx run notes-native:exact2-preview:duo
VX_LAB_VERIFY=1 pnpm nx run notes-native:exact2-preview:android
```

Expect `0 notes`, `Live 1 note`, `Live 7 notes`, then `0 notes`.
The temporary seven-note offset proves that a shared TypeScript change
reached the running process. Check the draft and Save action after resize,
large text and Duo fold changes where supported. Keep the report with the
kit digest, revision hashes and target. A successful web or Mac check
does not cover the simulator lab.

### Replay the four reports

Save the developer Mac reports as `iphone.json`, `ipad.json`, `duo.json` and
`android.json` in a private directory outside source control. Next to them,
save `checksums.json` with the same four target names as keys and the
64-character SHA-256 values printed after `Checked` in Rex as values.
Use the mini's values directly. The developer reports include extra fields.

Use a trusted kit manifest for `VX_LAB_KITS`. Run the check
from a checkout that contains the checker and the tested Notes sources.
No running simulator or pairing
credentials are required.

```sh
export VX_LAB_KITS="$HOME/.config/vezham/simulator-kits.json"
export VX_LAB_REPORTS="/absolute/path/to/notes-reports"
pnpm nx run notes-native:exact2-test-live-reports --skipNxCache
```

Expect four distinct jobs and 16 confirmed revisions. The [checker](../../../apps-internals/native-go/tools/lab/notes-reports.mjs)
compares the mini digests, installed kits, Exact revision and each pair of
Contract and TypeScript hashes. It also checks the count sequence, draft,
Save, iPad text sizes, Duo folds and shutdown. The two source hashes cover
the edited files. Keep the commit and the original reports for provenance.

## Live Notes on 26 December 2026

**All four targets passed** on `vezham-lab-mini` with Notes from `c189c04`.
The first Duo run kept the draft but scrolled Save out of reach after
refolding. The editor now scrolls just the fields and keeps Save and Cancel
visible. After the fix, each target ran all four revisions on its installed
Native Go host.

| Dedicated target      | Runtime             | Installed kit                                                                      | Editor layout                                     | Mini report SHA-256                                                |
| --------------------- | ------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| iPhone 17 Pro         | iOS 26.3            | [49374985877](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49374985877) | 402 pt stacked                                    | `3323abdffdfc27976a6e1acd2a6580091ec9cb97d247fd47e86b9fce1ebf958f` |
| iPad Pro 11-inch (M5) | iOS 26.3            | [49374985877](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49374985877) | 834 pt split, stacked with large text, then split | `1d60db714d9ec4bf180039c25cee9584fc7e1a8dbacb38d6a1e227e87786213f` |
| Vezham Native Go Duo  | iOS 27.3            | [49374985877](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49374985877) | 382 → 867 → 867 → 382 pt                          | `8f8b017f4da9a0593e907b5d9cfc1bea29a8d51c30ba00c7c3213b53b4fe3d4d` |
| Android Medium Phone  | Android 16 (API 36) | [49371831262](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49371831262) | 411.43 dp stacked                                 | `fdaa760ac79297ab41875c6a46cf0fcdda5d39f2c7f2c1a7a879db4efa8641ec` |

The probe kept “Meet at the pier” through the Contract change. It saved
the note, filtered by folder, searched, pinned, moved it to trash and
restored it. Changing the shared TypeScript rules produced `Live 7 notes`.
Restoring both files brought the count back to `0 notes`. Duo kept the draft
and Save enabled through the requested 0°, 130°, 180° and 0° positions.
The runner shut down each target and released the lab.

On macOS the same Contract and shared rules passed all four live
revisions across six window sizes. The standalone app passed 66 steps
and 23 assertions across two launches. All eight SQLite recovery checks
passed. The two existing Playwright tests passed across seven browser
profiles against the same local web bundle as on 23 December
(`8ef3d0313139`). The [standalone mobile SQLite checks](#verify-standalone-mobile-storage)
were pending on 26 December. The mobile previews used session data and existing binaries.

The first Android-only pass on 24 December used `63fec6d` and produced
mini digest `9854d97e53fc393300909ed0111d783b2e4bfa2d4b11a86018b91f45e757b0e7`.

## Data boundary

Save is explicit. The web client commits to IndexedDB and sends revision
notifications to other same-origin tabs. A stale editor can save a copy.
The standalone app keeps its notebook in its own SQLite database.
`app.preview.ts` supplies session-only data to Native Go with no grants.
Switching projects or reloading the data module discards preview data.
No account, server synchronization or cross-device recovery is included.
Use test notes only until the v0.9 account and workspace checks pass.

## Verification on 19 December 2026

| Check              | Result                                                                                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Paired generator   | Generated Notes from one key. Eight CLI tests and the Native Go generator fixture passed.                                                                                    |
| Browser            | Ten scenarios passed across Chromium, Firefox, WebKit, Mobile Chrome and Mobile Safari. These include offline editing, recovery of a stale tab and the narrow header layout. |
| Standalone macOS   | The SQLite Contract scenario passed 57 steps with 18 assertions, including the row delete action and restore.                                                                |
| Native Go on macOS | Four revisions passed in one session. The draft survived width changes through 900, 390, 619, 620, 880 and 390 points.                                                       |
| Tooling            | All 76 Native Go, native build and audit tests passed.                                                                                                                       |
| Simulator lab      | The lab was offline. See the [26 December results](#live-notes-on-26-december-2026).                                                                                         |

The two mobile browser profiles emulate browsers. Record native results
only after running the lab commands above on the dedicated targets.
