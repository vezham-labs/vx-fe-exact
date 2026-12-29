# Verify the two hosted builds

Use this after the comparison for a reviewed `timeline` commit succeeds.
The reviewer needs Node 24, pnpm, Python 3 and GitHub CLI with read access to
the repository's Actions runs, artifacts and logs. Use a trusted local
checkout for the verifier. The command does not build, deploy or sign apps.

| Platform  | Workflow                                                                          | Required comparison                        |
| --------- | --------------------------------------------------------------------------------- | ------------------------------------------ |
| `web`     | [Pilot reproducibility](../../../.github/workflows/pilot-compare.yml)             | Select `web` for both React products       |
| `macos`   | [Exact 3 Mac releases](../../../.github/workflows/exact3-mac-compare.yml)         | Select `both` for unsigned Todos and Notes |
| `android` | [Exact 3 Android payloads](../../../.github/workflows/exact3-android-compare.yml) | Compare both release builds                |

## Collect and verify

Copy the commit, numeric run ID and attempt from the reviewed workflow.
Use a fresh output directory for each comparison. This example uses the
[29 December web run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52449741762).

```sh
export VX_RELEASE_PLATFORM=web
export VX_RELEASE_COMMIT=cdaa956df3282d269ae7cfe7d4aac98f2f7bc970
export VX_RELEASE_RUN=52449741762
export VX_RELEASE_ATTEMPT=1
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
locally. Only a successful comparison writes the original JSON files and
`verification.json`. An existing output directory is never replaced.

Retain the reports privately with the release review before the Actions
artifacts expire. Keep the tested revision and the verifier revision with
the review. If the artifacts or logs have expired, retain any earlier
verified evidence as historical and use a new comparison for new evidence.

## Interpret the result

- [Web](./web-release.md) compares the normalized public files and build
  dependencies. Raw prerender timestamps can differ.
- [Mac](./exact/mac-release.md) compares the unsigned bundles, toolchains
  and input manifests. The two apps must pass in one workflow attempt.
- [Android](./exact/android-compare.md) compares APK contents with separate
  disposable signatures. The verifier checks each report's runner digest.

This command covers reproducibility. Keep QA, simulator observations,
performance, private data recovery and owner approval as separate
[release requirements](./rollout.md#10-release-and-roll-back-the-first-cohort).
