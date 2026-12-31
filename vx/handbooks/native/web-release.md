# Compare production web builds

Use the three-product comparison once the reviewed changes reach `timeline`.
Open [Pilot reproducibility](../../../.github/workflows/pilot-compare.yml) on `timeline` and select **web** with the
reviewed 40-character commit. The two [web workers](../../../.github/workflows/pilot-sample.yml)
install from the frozen lockfile. Only that step receives the private
HeroUI installation token. Each [build](../../../vx/tools/release/web-build.mjs)
reserves a separate build ID and runs uncached type checks and production
builds for Todos, Notes and CRM. It refuses a dirty checkout, existing app
output, inherited `V_APP_ID`, `V_APP_NAME` or `V_APP_VER` and a different pnpm
version. A failed compilation produces no usable report.

## Check the production pages for accessibility

Run the [web accessibility check](../../tools/release/web-accessibility.mjs)
with Chromium installed. The GitHub QA browser job runs it after the
Playwright suites.

```sh
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 pnpm nx run @vx:check:web-accessibility --skipNxCache
```

The Nx target serves three production builds on loopback, blocks external
requests and checks 56 states with axe-core. Each product gets four fresh
Chromium contexts covering 320 and 1366 CSS pixels in light and dark mode.
Each context includes the product's static offline page.

| Product | Other states in each context                                             |
| ------- | ------------------------------------------------------------------------ |
| Todos   | Empty list, open task, completed task                                    |
| Notes   | Empty library, editor, saved note                                        |
| CRM     | Directory, empty search, contact detail, conflict in English and Spanish |

The check requires one main landmark, a viewport that permits zoom and no
page-level horizontal overflow. The CRM checks also open a contact with
Enter, match its link name to the visible text and check the heading level
and available width inside the app. When a search has no matches, the
empty message and reset button replace the table and its column headings.
Each result includes the normalized asset digest. Review any `incomplete`
rules separately.

[Hosted report verification](./hosted-builds.md#match-browser-checks-to-both-web-builds)
uses the same scanner. All 56 results must match **both** builds. This includes
the 24 CRM states across the two widths and both themes. Use the verifier
from the original revision when reviewing historical two-product reports.
Run the [connected CRM checks](./connected-crm.md#browser-accessibility)
separately for authenticated workflows.

On 31 December 2026, the local Nx run passed all 56 states. Chromium
158.0.8127.18 and axe-core 4.14.0 reported no violations, incomplete
rules or page overflow. A separate run of the two-product scanner matched
all 32 state and asset digest pairs from the same builds. Both runs were
local. The hosted report comparison still requires a reviewed revision.

Keep the [metadata patch](../../../patches/vezham-config-27.0.0.patch)
until `@vezham/config` generates both TanStack and offline pages without
a zoom cap and supports the local install asset setting below. Regenerate
all three apps after changing that dependency. AppFrame
already provides the main landmark. Use sections or ordinary containers
inside it. Verify screen-reader announcements, real zoom, keyboard focus
and native controls separately before rollout.

## Check local install images

The install checks cover CRM, Notes and Todos. Each selects `branding.assetHost: self` in `vx.app.yaml`.
Use one origin per product. The install manifest, Apple touch icon, pinned
tab, favicons and desktop tiles reference each app's own public files.
App versions remain in image URLs. Other products keep the CDN default.
The pilots omit optional store screenshots and Apple startup images
until the team supplies approved files. Review the provisional
artwork for all three products before distribution.

Run the [production browser check](../../../vx/tools/release/web-install.mjs)
with Chromium installed for Playwright.

```sh
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 pnpm nx run @vx:check:web-install --skipNxCache
```

On 29 December 2026 both earlier manifests passed Chromium's checks even
though all eight sampled CDN icon URLs returned HTML with HTTP 404. The new
check blocks external requests, decodes 15 different images per app and
checks MIME types and pixel sizes, including the 192 and 512 pixel icons.
It opens each manifest start URL and requires the correct control to be
usable. CRM must open the contact directory with an editable search box.
The offline home checks below cover Notes and Todos. For authenticated
CRM drafts use the [connected test](./connected-crm.md#local-checks).
Verify the deployed host and actual installation on Windows and Linux
separately.

### Three install manifests on 31 December 2026

At `ee695fb5`, the CRM pinned tab SVG declares a 64 × 64 size and keeps
the original drawing and viewBox. Chromium decoded 15 local install
images per product and opened all three start URLs. Chromium confirmed that the CRM
search box was editable. Notes and Todos also passed offline restart and editing.

Two uncached production builds from one checkout matched across 190 files
after normalizing route timestamps. Only CRM's normalized digest changed
from the [earlier comparison](#three-product-web-comparison). The new
CRM digest is `2a147f74b7e9649f1d8b8575c8ad13fc0c1e403b3d464925681b272611de5ef0`.
The combined digest is
`fc6ee45f225ecfbf6d4a96e97f306849e28685d2ba565209c393473dbbad0e74`.
All 56 browser states matched the new assets. Chromium and axe reported
no automated violations, incomplete rules or horizontal page overflow.
Repeat the comparison on independent hosted workers before promotion.

## Reopen the home screen offline

The [private web shell](../../../packages/vx/web-shell/src/lib/web-shell.js)
is opt-in for the production React builds of Notes and Todos. Serve each
product from the root of its own secure origin. Open it online first.
After the worker installs, close the app, disconnect, and reopen it from
the same browser profile. The home page, manifest start URL and Home
shortcut should work. Clearing site data or browser storage eviction
requires another online visit. Development mode skips registration.

Notes saves edits in its existing IndexedDB notebook. The simple Todos
home page still keeps tasks in memory for the current page. Reloading
clears those tasks. For persistent queues and workspace isolation use the
[connected rehearsal](./connected-todos.md#rehearse-a-web-rollback)
on its separate loopback origin.

For a release that uses browser account cookies, also run the
[account rollback rehearsal](./connected-todos.md#rehearse-a-browser-account-rollback).
It uses two distinct builds and checks isolation across a login change,
a lost reply and a return to the newer build. This route requires a
network connection to open. Its private data stays out of the shell cache.

The build creates `/home-offline.js` with an explicit list of public
assets and their integrity values. The worker fetches the static
`/_shell.html` without credentials and checks the product name and
referenced assets. If the host redirects that path, it requests only
the same-origin `/_shell` alias. The worker keeps navigation responses,
workspace and API requests, arbitrary query strings and requests with
authorization or range headers out of its cache. Home navigation tries
the network first. Only a network failure uses the saved shell.

Run `pnpm nx run @vx:check:web-install --skipNxCache` with the production
environment above. The [offline test](../../tools/release/web-offline.mjs)
uses fresh Chromium contexts and synthetic data. It checks the public
cache inventory, rejects a damaged icon and a shell with stale asset
references, then installs a repaired update. It closes the old tab and
stops the server before reopening the app, exercising edits and trying
excluded routes. It also verifies that an unrelated cache survives.
The local server covers direct files and a simulated clean URL redirect.

For an update or restore, publish the matching worker, shell and assets
together and keep the worker URL revalidatable. Close older tabs to let
the waiting worker activate. A failed installation leaves the previous
worker active. An older release without this worker needs a tested
retirement path before rollback. Removing its file alone can leave
previous clients controlled. Keep the deployed HTTPS host, OS install,
storage pressure and real deployment rollback on the release checklist.

### Local restart results on 29 December 2026

Two uncached builds from one working tree produced identical worker
scripts for each product. Only prerender timestamps changed in the site
output. Chromium reopened both apps with the server stopped. Notes
cached 35 public files and retained a new note after reload. Todos
cached 37 and cleared the in-memory task on reload. Both apps passed the
rejected update checks. The 32 local accessibility states had no reported
axe violations. Repeat this on the deployed origins before rollout.

The [connected Todos restore](./connected-todos.md#verify-the-retry-after-a-lost-response)
uses a different worker and a versioned database. Its two receipt failure
cases check browser requests as well as server writes. Preserve any
controller, module or cache diagnostics on failure.

## Review the hosted reports

Keep both artifacts before their 14-day retention expires. Each contains
one report, `pilot-web-first.json` or `pilot-web-second.json`. Record
the commit, run, attempt, two report SHA-256 values and combined build
digest from the comparison job. Download only the reports from that
attempt and run the [verifier](../../../vx/tools/release/web-evidence.mjs)
from the reviewed checkout.

```sh
reviewed=$(git rev-parse HEAD)
node vx/tools/release/web-evidence.mjs "$reviewed" \
  /path/to/pilot-web-first.json /path/to/pilot-web-second.json
```

Match both printed report hashes with the original comparison summary.
The report hashes bind the raw files' digests, build IDs and run details.
The combined digest covers the commit, host OS and architecture,
Node and pnpm versions, workspace and package manifests, both lockfiles,
prepared HeroUI Pro distribution, product IDs through the checked
configuration and normalized production files. A report pair alone
cannot authenticate its origin. Check the Actions run before promotion.

On failure, review the dependency and product fields in both reports.
A changed script, different file count, repeated build ID or mismatch
in revision, slot or run attempt fails the check. Rerun both jobs
together.

## Rehearse on one Mac

Use two fresh local checkouts of the same revision and run a frozen
workspace install in each. Verify both have the same prepared HeroUI
Pro package. Keep the evidence outside both checkouts. Use one shell
and replace the paths below with the two workspace roots.

```sh
cd /path/to/first/checkout
evidence=$(mktemp -d)
reviewed=$(git rev-parse HEAD)
node vx/tools/release/web-build.mjs "$reviewed" first "$evidence/first.json"
cd /path/to/second/checkout
node vx/tools/release/web-build.mjs "$reviewed" second "$evidence/second.json"
node vx/tools/release/web-evidence.mjs "$reviewed" \
  "$evidence/first.json" "$evidence/second.json"
```

The local check exercises the same build and comparison code. The
hosted check additionally requires two successful job results, the
matching job digests and the expected run and attempt.

## Local comparison on 28 December 2026

At `d5ae5114`, two clean checkouts on this Mac used
Node 24.20.0 and pnpm 12.14.0. Each checkout ran an offline frozen
install with lifecycle scripts disabled and used the existing prepared
HeroUI Pro files. All 538 package file hashes matched in each checkout.
Both ran the uncached Nx type checks and production builds in sequence.

Raw digests differed in both products. Only the [prerendered route
timestamps](./rollout.md#web-build-comparison) are normalized.
Each normalized file set also matched the one exercised by the
[first visit checks](./exact/measure-web-start.md) at `d3696918`.

| Product | Files | Normalized SHA-256                                                 |
| ------- | ----: | ------------------------------------------------------------------ |
| Todos   |    50 | `df699a97bf989be467bedc498b2557af52263a61787ad3f71256dc4b46d730d5` |
| Notes   |    46 | `77174a6e276bf0819ef8a9021126a35a291a73e49bb6f364d98679f73f4c34ae` |

The web build digest was `b9fe0a8dcab666a8bae8c332623bfc16230f69289544800040e1dff9bbb4c584`.
The two local reports remain outside Git at
`dist/release/d5ae51140ce7a4632d6d6687242122224b3a9ed4/web/`.

| Report        | SHA-256                                                            |
| ------------- | ------------------------------------------------------------------ |
| `first.json`  | `1640016573ef9829928a030c2527ab1241939cb272708567fed1e4e227a623d9` |
| `second.json` | `a34c450e8bd8b32527ee0adb58c269c648eaa0b7d7032ad389046e21475b8969` |

The local release suite passed all 84 tests. The tests exercised
workflow wiring, replayed reports, mismatched builds, stale files,
missing reports and mixed attempts.

## Verified hosted comparison on 28 December 2026

[Run 52304182725](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52304182725),
attempt 1, checked `503727921e495ecbe08e03a6e6c84494b8b783f4` on
GitHub runners 1000003378 and 1000003379. A third runner compared the
reports. Running the same verifier on both downloaded reports reproduced
the logged digest and both report hashes. The 50 Todos and 46 Notes
files have the same normalized product hashes as the local table above.

| Evidence      | SHA-256                                                            |
| ------------- | ------------------------------------------------------------------ |
| Hosted build  | `d220c36b106e8c1da065cbe703827535acfa6b8e3e9637e42c02bc155b016021` |
| First report  | `66a9b45f45c4eab05a7366183f891d98a76ab0fe323e6d43a4d4581d3225ab56` |
| Second report | `a0a7964af2605c474180b29aaef10fa78b3068b8b94c574a465ee063aaf6affc` |

The local review copies are `web/first.json` and `web/second.json`
under `dist/release/503727921e495ecbe08e03a6e6c84494b8b783f4/`.
This comparison covers the React production assets. Repeat it for any
new release candidate. The Exact hosts have separate checks.

## Verified hosted comparison on 29 December 2026

[Run 52383340847](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52383340847),
attempt 1, built `7f248361fd86768840634e75bba4616d22bd691d` twice on
separate Linux runners. A third runner verified the reports. The two archive
hashes matched the GitHub artifact records. The local verifier reproduced
the combined digest and both report hashes from the comparison log.

| Evidence                   | SHA-256                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| Hosted build               | `0926c3dc2820a7a3189a06d94c572501e072f4324641a49241bf637b57d027e9` |
| First report               | `a6ff3f93e2d4021e247f54b1b10d5d7097378a9594115579bad23d77083027cb` |
| Second report              | `7906a36efbcd2ba1762af09171a91fb0bf9b24e2b57f785e2201d7a1f4628b94` |
| Normalized Todos, 50 files | `9f15ff73b57c3532c2c648e4bc0ac68c5124edbb34d531c3a0f8833633e756ae` |
| Normalized Notes, 46 files | `77174a6e276bf0819ef8a9021126a35a291a73e49bb6f364d98679f73f4c34ae` |

The Todos digest also matches the local [typing and rollback checks](./exact/measure-web-list.md).
Build IDs differ by design. Keep these normalized results separate from
signed native packages and repeat after changing product inputs.

## Keyboard fixes on 29 December 2026

[Run 52394429541](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52394429541)
built `e236744bf21e91eb4c70ec5d45d1c3e5d895afa9` twice, attempt 1.
A third runner compared both reports. Local verification matched the ZIP
hashes, comparison output and both normalized production sites.

| Evidence        | SHA-256                                                            |
| --------------- | ------------------------------------------------------------------ |
| Hosted build    | `d5245b47e1b52be1443783b940335454236759a0be7f67fe0cef8ec11d66f7d0` |
| First report    | `0837168a98d2dba8e7ced205cf1a139ed69e17e1ee919312deeaebe311db269f` |
| Second report   | `32a46910cff72e28448d9493ded8761134f85a8ec8223039bfbb584ffa25b190` |
| Todos, 50 files | `36699388a128541f4a543734fe8f7db207e70b6d059d1f5037f3c504fde04f5d` |
| Notes, 46 files | `24886c3f0bf96b6f51fdb8b789e9132cf6edc00742e91b22a5f56db95aadf884` |

Run the [Todos](../../../apps/todos-e2e/src/app.test.ts) and
[Notes](../../../apps/notes-e2e/src/app.test.ts) browser cases together.

```sh
V_IS_DEBUG=false NODE_ENV=production RAYON_NUM_THREADS=1 \
  pnpm nx run-many -t e2e -p notes-e2e,todos-e2e --skipNxCache --parallel=2
```

The local matrix passed all 28 Todos cases and 21 Notes cases. Keyboard
deletion focuses the next task, the previous task at the end of a list or
the empty list's input. The note editor focuses the title on entry. Saving
returns focus to Edit. Cancelling returns focus to New note or Edit.
Separate keyboard runs at widths of 1,366 and 320 CSS pixels also passed
with reduced motion. The narrow runs used forced colors. These checks
cover keyboard operation. A screen reader and visual contrast review
remain open.

The [Todos rollback](./connected-todos.md) retained an unsent edit,
kept it private across workspace and account changes and retried the
original operation exactly once after a lost reply. The [Notes rollback](./notes.md#rehearse-notes-recovery)
preserved an offline edit and pin at revision 3 and left a future notebook
format untouched.

| Product | Test                                                                      | Observed median                                                                                           |
| ------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Todos   | [Three 1,000-task runs](./exact/measure-web-list.md)                      | 30.4 ms input p95, 33.5 ms scrolling p95, 943 ms pull and 2,121 ms catch-up                               |
| Notes   | [Four 1,000-note runs per build](./notes.md#compare-two-notes-web-builds) | 852.5 ms current and 877 ms restore to list readiness, 31 ms current input p95 and 17 ms scroll frame p95 |

Use these measurements as local observations. Set release budgets with
the product owners before expanding the pilot.

## Local comparison after the workspace access change

On 29 December 2026, two clean checkouts of `76f58f7d` on one Mac used
separate frozen offline installs. Both matched the tested production pages
after timestamp normalization. The raw timestamps differed. The combined
comparison digest was `e13f2213af7a959837dc1b3f622ce4968705a7f11357600342102d0cb0d41b78`.

| App   | Files | Normalized SHA-256                                                 |
| ----- | ----: | ------------------------------------------------------------------ |
| Todos |    66 | `4e4b6427710c3c78ba0f4ebe6673bcceb7d040f889bd7d5acc90c68e337eca21` |
| Notes |    62 | `99e1f26b7f9d158e893cc1e7318da76c6f6c7b7ccc0fda525a1393cfb9e628dd` |

All 28 Todos browser cases passed. A separate run passed the
[account checks](./connected-todos.md#idle-workspace-access) with local
identities. Both apps passed the offline restart and damaged asset checks.
All 32 accessibility states matched the two payloads, with zero automated
violations, incomplete checks or horizontal overflows.

At `467efd15` the same Todos payload ran the [1,000-task workload](./exact/measure-web-list.md)
with Go `1e56b85` and temporary workspaces. Median results across three
fresh Chrome processes were 855 ms for the first pull, 2,095 ms for
catch-up, 32 ms for input p95 and 33.5 ms for scrolling p95. Every run
recovered a lost reply. These results describe this Mac and test data.
The product owner still needs to approve performance budgets.
Local reports and checksums are in
`dist/release/467efd15d9f51768b93d2b6024b48b3485aa8f54/workspace-review/summary.json`.

## Local check on 31 December 2026

Two fresh checkouts at `fbbe3428` on one Apple silicon Mac used Node 24.20.0,
pnpm 12.14.0, offline frozen installs with lifecycle scripts disabled and the
same local HeroUI Pro distribution. All 540 prepared package files matched.
Both builds passed uncached type checks. Raw digests differed only because
of the route timestamps handled by the verifier.

| Product | Files | Normalized SHA-256                                                 |
| ------- | ----: | ------------------------------------------------------------------ |
| Todos   |    66 | `5cbf6771c29bf76d7a6112ed01c2568ea126c930ab0bb6005cce7dedc63a70d3` |
| Notes   |    62 | `9fbf07527f4b551ca16e42c59b8cf22e9da0cf9d8312cf8157ec01d56678268c` |

The [verifier](../../tools/release/web-evidence.mjs) produced combined digest
`b6d16a3c7346443a5f4c50a6437bfd55fde3f9bc33b1266512cf7db534dbda1c`.
Both install checks verified 15 local images, rejected a damaged asset and a
stale shell, then reopened offline, edited content and checked shortcuts.
Chromium 158.0.8127.18 with axe 4.14.0 reported no violations, incomplete
rules or horizontal overflow across 32 states. Both products’ accessibility results
matched the normalized assets. Manual assistive technology review remains open.

The Exact 3 browser checks passed separately in the second checkout. Todos
covered SQLite migration, interrupted recovery, access changes and reopening
a queue under its original owner. Notes preserved drafts through rollback
and re-upgrade, including conflict review and restoring a trashed note.

The workspace payload check also requires a CRM build. A separate comparison
of its 63 files at `fbbe3428` and `b8ac6bb9` matched after timestamp
normalization. The latter commit keeps the two generated HTML pages in
the generator's own format. The [connected CRM tests](./connected-crm.md)
passed after a rebuild with no tracked changes. CRM is outside the two-pilot
digest above. Independent hosted builds require their own evidence.

## Three-product web comparison

At `fac21032` on 31 December 2026, two clean local checkouts on one
Apple silicon Mac used Node 24.20.0 and pnpm 12.14.0. Each used a frozen
offline install with lifecycle scripts disabled. All 540 prepared HeroUI Pro
files matched. Both uncached Nx builds passed type checks for all three
products. The raw file digests differed. After normalizing prerendered
route timestamps, all 190 files matched.

| Product | Files | Browser states per build | Normalized SHA-256                                                 |
| ------- | ----: | -----------------------: | ------------------------------------------------------------------ |
| Todos   |    66 |                       16 | `5cbf6771c29bf76d7a6112ed01c2568ea126c930ab0bb6005cce7dedc63a70d3` |
| Notes   |    62 |                       16 | `9fbf07527f4b551ca16e42c59b8cf22e9da0cf9d8312cf8157ec01d56678268c` |
| CRM     |    62 |                       24 | `391e95b494e87a97510a66e48f71a637555a4dab716b04a0082258b58422e358` |

The build digest was `2dfdf344a9e338d862b3fd447234b642ec038d3502f25248dde1e0a7aa8847e2`.
Chromium 158.0.8127.18 and axe-core 4.14.0 checked each build separately.
All 112 results matched both normalized manifests. No scan reported an
automated violation, incomplete rule or horizontal page overflow.

The [first-visit benchmark](./exact/measure-web-start.md) still times Todos
and Notes, which have matching Exact 3 editors. A two-product sample cannot
pass the new web comparison. Repeat on separate hosted workers before
promotion. Use the [service rollback test](./service-recovery.md#recover-a-signed-in-crm-draft)
to exercise the CRM queue against Go.
