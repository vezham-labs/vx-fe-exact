# Verify the two hosted builds

Use this verifier for web and Android on a reviewed `timeline` commit.
The GitHub entries for Apple are for historical checks. Follow the
[build provider policy](./stable.md#build-providers). For Xcode Cloud use the [Mac](./exact/mac-release.md#compare-with-xcode-cloud)
or [combined Mac and iOS](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
verifier. Keep both samples from one provider. For the full [v1.0 comparison](./qualification.md#evidence-rules), use `@vx:verify:stable-builds`. It checks all three Apple products and re-fetches the GitHub evidence.

The reviewer needs Node 24, pnpm, Python 3 and GitHub CLI with read access to
the repository's Actions runs, artifacts and logs. Use a trusted local
checkout for the verifier. The command does not build, deploy or sign apps.

| Platform  | Workflow                                                                          | Required comparison                        |
| --------- | --------------------------------------------------------------------------------- | ------------------------------------------ |
| `web`     | [Pilot reproducibility](../../../.github/workflows/pilot-compare.yml)             | Select `web` for Todos, Notes and CRM      |
| `macos`   | [Exact 3 Mac releases](../../../.github/workflows/exact3-mac-compare.yml)         | Select `both` for unsigned Todos and Notes |
| `ios`     | [Unsigned iOS archives](../../../.github/workflows/exact3-ios-rehearsal.yml)      | Compare Todos and Notes on two Macs        |
| `android` | [Exact 3 Android payloads](../../../.github/workflows/exact3-android-compare.yml) | Compare all three release builds           |

## Collect and verify

Check out the reviewed commit. Set `VX_RELEASE_RUN` and `VX_RELEASE_ATTEMPT`
to the numeric run ID and attempt for that commit. Use a fresh output
directory for each comparison. The web command expects three products.
For Android, export `VX_STABLE_COHORT=1` and set `VX_RELEASE_PLATFORM=android`. For older two-product runs, use the verifier at the original revision.

```sh
export VX_RELEASE_PLATFORM=web
export VX_RELEASE_COMMIT="$(git rev-parse HEAD)"
export VX_RELEASE_RUN="${VX_RELEASE_RUN:?Set the reviewed run ID}"
export VX_RELEASE_ATTEMPT="${VX_RELEASE_ATTEMPT:?Set the matching attempt}"
review=$(mktemp -d)
export VX_RELEASE_REPORTS="$review/$VX_RELEASE_PLATFORM"
pnpm nx run @vx:verify:hosted-builds --skipNxCache
cat "$VX_RELEASE_REPORTS/verification.json"
```

Use the latest successful attempt of the selected run. If a sample failed
or was rerun independently, rerun the whole comparison. A new attempt while
downloading invalidates the check. A queued or cancelled build supplies no
proof of a match.

The [verifier](../../tools/release/hosted-reports.mjs) checks the source
repository and revision, workflow, three jobs and distinct runners. It
compares each archive digest to GitHub's record and reads only the expected
JSON members in memory. It checks the run, attempt and slot, matches each
report hash against the comparison log and repeats the platform comparison
locally. For Android and iOS it also reads the log of the job that
produced each archive. Each expected filename and report hash must
appear there exactly once. A missing log or conflicting receipt stops
verification. The verifier keeps the reports and discards the worker logs.
After downloading, the verifier checks the job listing, attempt and check
suite again. If they changed, repeat the review. Only a successful check
writes `verification.json`. An existing directory is never replaced.

GitHub may attach a QA summary to a comparison on the same commit.
A long comparison can receive one from push QA and another from scheduled
QA. The verifier records their IDs separately in `qaSummaries`. It checks
each entry against the GitHub Actions check run, including its check suite,
revision, success status and timestamps. These entries must have no runner,
steps, labels or elapsed time. The three workflow jobs must still pass
on distinct runners. Other extra jobs stop verification.

### When a release check fails on the same commit

GitHub can attach a failed Release Summary to an otherwise successful
comparison. The verifier checks its GitHub Actions identity, suite, commit,
failure status and timestamps. If all comparison checks pass and only this
type of check fails, the Nx command still exits with an error. It saves
the original build reports and `blocked-comparison.json` in the new
directory. Review `failedReleaseChecks` and the corresponding release run.
The diagnostic records what matched. It never counts as release approval
and never replaces `verification.json`.

Missing logs, a changed job list, an unknown summary, a failed build
worker or a bad digest prevent even this diagnostic. Preserve the failure
and collect new evidence from a successful run after resolving it. See
the [iOS example](./exact/ios-archive.md#verified-todos-and-notes-comparison-on-30-december-2026).

Retain the reports privately with the release review before the Actions
artifacts expire. Keep the tested revision and the verifier revision with
the review. If the artifacts or logs have expired, retain any earlier
verified evidence as historical and use a new comparison for new evidence.

## Match browser checks to both web builds

Use a trusted local checkout with Chromium installed. Build the React
sites first, then leave their public files in place for the verifier.
Use the same reviewed checkout, run ID and attempt as above.

```sh
set -eu
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 \
  pnpm nx run-many -p todos notes crm -t build --parallel=1 --skipNxCache
review=$(mktemp -d)
VX_RELEASE_PLATFORM=web \
VX_RELEASE_COMMIT="$(git rev-parse HEAD)" \
VX_RELEASE_RUN="${VX_RELEASE_RUN:?}" VX_RELEASE_ATTEMPT="${VX_RELEASE_ATTEMPT:?}" \
VX_RELEASE_REPORTS="$review/web" VX_RELEASE_CHECK_WEB=1 \
  pnpm nx run @vx:verify:hosted-builds --skipNxCache
cat "$review/web/verification.json"
```

The optional flag runs the [local accessibility check](./web-release.md#check-the-production-pages-for-accessibility)
against all three public directories. Each of the 56 states must have the
corresponding normalized product digest from **both** hosted reports.
Missing or repeated states, unexpected dimensions or themes, violations,
horizontal overflow or a different site stop the review before any reports
are saved. The check uses the same normalization for prerender timestamps
as the web comparison.

Keep `local-accessibility.json` with the downloaded reports. Its SHA-256
appears in `verification.json`. Review the rules in each `incomplete`
array separately. A match ties the browser results to the public files.
It does not cover the deployed origin, screen readers or manual review.
Leave `VX_RELEASE_CHECK_WEB` unset to download the hosted evidence alone.

## Interpret the result

- [Web](./web-release.md) compares the normalized public files and build
  dependencies. Raw prerender timestamps can differ.
- [Mac](./exact/mac-release.md) compares the unsigned bundles, toolchains
  and input manifests. The two apps must pass in one workflow attempt.
- [iOS](./exact/ios-archive.md) compares both unsigned standalone apps
  for iPhone and iPad. Each Mac produces one report with both products.
  Verify the two product digests in `verification.json`. Earlier Todos-only
  reports have a [separate offline replay](./exact/ios-archive.md#retain-the-proof).
- [Android](./exact/android-compare.md) compares APK contents with separate
  disposable signatures. The verifier checks each report's runner digest
  and requires standalone Todos sign-in evidence. Use the
  [offline lab replay](./exact/android-compare.md#replay-an-earlier-lab-comparison)
  for earlier reports.

This command covers reproducibility. Keep QA, simulator observations,
performance, private data recovery and owner approval as separate
[release requirements](./rollout.md#10-release-and-roll-back-the-first-cohort).

## Pilot results on 29 December 2026

All four workflows ran on `timeline` at [`cdaa956d`](https://github.com/vezham-labs/vx-fe-exact/commit/cdaa956df3282d269ae7cfe7d4aac98f2f7bc970),
attempt 1. The local verifier at `e2449e01` passed all 145 release tests.
It retrieved the six web and Android reports, checked the GitHub archive
digests and reproduced the comparisons. A separate download matched each
of the six reports byte for byte.

| Check                                                                                | Result                                                                                                                |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| [Repository QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52449708685) | All nine jobs passed, including the web install and accessibility step.                                               |
| [Web](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52449741762)           | Both hosted builds and the local build matched on normalized files for Todos and Notes.                               |
| [Android](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52449753691)       | Both builds matched on unsigned content for each app. The signed APK hashes differed as expected.                     |
| [Mac](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52449747705)           | Neither `xcode-27` job acquired a runner in 15 minutes. Both ran zero steps. The comparison failed with no artifacts. |

For each Android app, the inputs, tool versions and 11 unsigned payload
entries also matched the [previous comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52389606220).
This checks build outputs only. It does not exercise the Android emulator.

Local browser checks recorded 16 states per product with no automated
accessibility violations or horizontal overflow. The local offline install
lacked the generated HeroUI Pro CSS, so the check reused the matching
prepared package on this Mac. The two hosted builds installed independently.
The local connected checks used a Go test server built from `436aef2`.

[Local optimized builds and archive replays](./exact/mac-release.md#fresh-builds-and-archive-replays-on-29-december-2026)
passed at the same frontend revision. Each pair of Todos and Notes runs
covered 239 steps in 42 launches. Keep these results in `mac-local/`
beside the original `hosted/` reports. Both apps ran on one Mac.
The independent build result is still missing.

Keep the cohort on hold. Repeat the Mac comparison on available Apple
silicon workers and run the simulator matrix on the chosen revision.
The previous lab results apply to their original revisions. A real test
tenant, platform credential storage, the deployed API, performance limits,
recovery checks and owner approval are still required for release.

## Notes search revision on 29 December 2026

Review [`99bf1d71`](https://github.com/vezham-labs/vx-fe-exact/commit/99bf1d7181a7adfad97ccee3b88cdb685bb11551)
separately from the earlier builds. The change affects React Notes and its
tests. The [1,000-note comparison](./notes.md#search-with-a-full-notebook-on-29-december-2026)
measured a drop in median search p95 from 133.85 ms to 21.15 ms across
eight alternating runs. All 28 browser cases and the offline rollback passed.

| Check                                                                          | Result                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52459975281)      | All nine jobs passed.                                                                                                                                                                                                                  |
| [Web](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52459976016)     | Both hosted builds and both local builds matched after normalization across 66 Todos files and 62 Notes files. The Chromium check matched the same payloads in 32 states with no incomplete checks, violations or horizontal overflow. |
| [Android](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52460129069) | The two builds per app matched on inputs, tools and all 11 unsigned entries. They also matched both builds at `cdaa956d`.                                                                                                              |
| [Mac](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52460122112)     | GitHub reported an arm64 capacity shortage. Neither macOS 26 job acquired a runner. Both ran zero steps and the comparison failed.                                                                                                     |

The isolated local web checkout reused the prepared HeroUI Pro dependency
after its package manifest and distribution hashes matched the hosted reports.
The [local verifier](../../tools/release/read-report-zip.mjs) now passes only
the archive bytes to a fixed Python reader over standard input. It accepts
one or two named JSON reports up to 1 MiB each, rejects duplicates and links,
and checks the exact filenames for the selected job. All 149 local release
tests and the repository audit passed.

The [Mac recovery replay](./exact/mac-release.md#replay-a-local-rollback-without-compiling)
used the retained `cdaa956d` apps on one Mac after verifying their inputs at
`99bf1d71`. Todos and Notes passed 239 steps over 42 launches against the
local `436aef2` Go fixture. Separate checks against local Go revision
`20838e7` covered expired access, restart, pending writes and workspace isolation.

Keep rollout on hold. Repeat the Mac comparison with two available workers
and run the [simulator checks](./exact/mobile-lab.md) on the selected build.
The local Go fixtures leave tenant sign-in, secure credential storage and
the deployed API unverified. Record performance limits and owner approval
before opening a cohort.

## Workspace access revision

All [nine QA jobs](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581578005)
passed on `918fe437f9e96a6395322e1750fcd6227aabed7d`. The following
comparisons used attempt 1 on distinct hosted runners. The web
verification used the same verifier source as the reviewed commit.
The local Android repeat and iOS verification used the worker log checks in `1458762a`.

| Comparison                                                                           | Verified content                                              | Build digest                                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------ |
| [Web](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581650402)           | 66 Todos and 62 Notes files after timestamp normalization     | `b4f358de95c1523de40842a51e2e14dc85ce03cfbf5d8ce7bfefe9b1c563e8b8` |
| [Android Todos](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581658905) | 11 staged files and 11 APK members                            | `e927283b4b3696dbd987785b2ef4bd8a9a535f09be3720d5eb267477c8954f0f` |
| [Android Notes](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52581658905) | 12 staged files and 11 APK members                            | `e528bf33ee43a24898917607b0fba2757f322b8649df4f45052691aa95902d39` |
| [iOS Todos](./exact/ios-archive.md#verified-ios-comparison-on-30-december-2026)      | 10 unsigned iPhone and iPad app files and the executable UUID | `77c6b6c61001b45dcb8952b47d51b0268fc7c376d923eaee2d4a67c4b69dc852` |

The [16 first visits](./exact/measure-web-start.md#first-visits-after-the-workspace-access-change)
and the 32 accessibility states used matching local React assets. The
automated scan recorded no incomplete rules, violations or overflow.
Each Android report matched its sample log and the comparison log.
Both products matched their earlier inputs, toolchains and APK contents
at `99bf1d71`. Disposable signatures are outside the comparison.

The local reports are under `dist/release/918fe437f9e96a6395322e1750fcd6227aabed7d/hosted`.
Keep `web/`, `ios/` and `android-log-check/` with their respective `verification.json`
files. The [Mac capacity check](./exact/mac-release.md#runner-availability-at-918fe437)
produced no Mac apps. No simulator, production login or signed distribution
test is implied by the web or Android comparison.
