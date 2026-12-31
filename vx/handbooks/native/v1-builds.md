# V1.0 build review

## Candidate on 31 December 2026

The comparison uses [`ff7304e1`](https://github.com/vezham-labs/vx-fe-exact/commit/ff7304e146b266bd9118687d3025747c5bef4ccd),
the end of the [84-commit frontend review](https://github.com/vezham-labs/vx-fe-exact/compare/7efd64ed...ff7304e1).
The build scripts use Exact 3 at `c4ad19469dad`. Treat later changes to QA
or documentation as separate revisions. No build below signs or distributes
a customer app. GitHub Apple silicon jobs were deferred for this review.

| Output                   | Evidence                                                                                          | Result                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| React web                | [GitHub Actions 52953567730](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52953567730) | Two Ubuntu runners matched for Todos, Notes and CRM. The local browser check covered 16 Todos, 16 Notes and 24 CRM states. |
| Android release payloads | [GitHub Actions 52953571959](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52953571959) | Two independent runners matched for Todos and Notes.                                                                       |
| macOS                    | Xcode Cloud build 7, ExactMacFirst and ExactMacSecond                                             | Both unsigned apps matched.                                                                                                |
| iOS device archives      | Same two actions in build 7                                                                       | Todos matched. Notes failed the executable comparison.                                                                     |

The [hosted build verifier](./hosted-builds.md) checked the GitHub reports
against the reviewed commit, workflow, run attempt and independent jobs.
The web comparison digest was
`86fe4cff7430a778c367f295e79f6198f8254d82b999ec5d6db5d880a0f1cebc`.
The Android digests were
`5589fcb5bdba7e6ffc58d080dc529bcf374154223d951a88dbb493dc5dbb69e1`
for Todos and
`0258684fb85c62191721960d6fde731b1345fec2c54476539bfd4f6d8cab0498`
for Notes.

## Apple comparison

Use the [combined verifier](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
with the original post-build logs from both actions. Build 7 used Xcode
27.3 (27C47) on macOS 27.3.1 (26C91). Both actions succeeded, and eight
distinct compilation IDs passed validation. The comparison then rejected
Notes on iOS.

The Notes inputs and non-executable files matched. The two unsigned
executables were each 8,025,120 bytes. Their UUIDs and SHA-256 digests
differed. Comparing the `VX_IOS_SECTION` lines from the two pre-build
logs found 76 matching sections out of 78. Only `__TEXT,__stubs` and
`__TEXT,__objc_stubs` differed, both in Notes. This isolates a difference
in the linked output. The cause remains open. Preserve the original
reports and keep the byte comparison intact.

To repeat, verify that `timeline` still points to the reviewed commit and use
**Start Build** on the unsigned comparison workflow. Xcode's **Rebuild**
produces a distinct trigger. Build 8 used that trigger and stopped in
preflight. The workflow requires a fresh manual start. Never pair actions
across different build numbers.

## Simulator evidence

The GitHub Actions [Todos](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52953576311)
and [Notes](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52953580493)
Android lab packages passed the ZIP, receipt, fixture and APK digest
checks on attempt 1. These are development packages used for emulator
checks. The release comparison above uses a different build profile.

On `vezham-lab-mini` each Android app ran in its own read-only Medium
Phone API 36.1 emulator. The installed APK bytes matched the respective
GitHub package. Both apps passed launch, edit, save, restart and
persistence checks. The Todos run used Alice in North with the loopback
Go service at `04cbfb0`. One item remained queued at revision zero after
restart. Notes reopened its saved note. A lab disconnection interrupted
the initial Notes run. The successful retry used the original verified
package. Both reports recorded new process IDs, and ADB listed no device
after the tests.

The [earlier CRM run](./connected-crm.md#connected-mobile-rerun) passed 16
checks on the four lab targets with local grants and Go `04cbfb0`. The
connected CRM app inputs were unchanged through `ff7304e1`. Keep that
result attributed to the original kit.

## QA

[The first QA run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52953542871)
passed lint, formatting, types, tests, end-to-end checks and build.
React Doctor scored 49 after flagging the CRM compiler and archive calls.
[The QA fix](https://github.com/vezham-labs/vx-fe-exact/commit/2a6ab4a7701d1b04ff3e892c0ddb50620c129ffb) uses the shared Exact simulator arguments, verifies the sole staged
bundle against the expected CRM identity and limits packaging to the
private output directory. The packager rejected a stale Swift input and
accepted the matching iOS and Android inputs. All 210 local release tests
passed. Fallow scored 90.3 and React Doctor scored 91 with the original
thresholds.

## Evidence and scope

The local review directory is
`dist/release/ff7304e146b266bd9118687d3025747c5bef4ccd/`.
Keep the GitHub reports under `web/` and `android/`, the two original
Apple post-build logs and pre-build section records under
`xcode-cloud-7/`, and the emulator reports and build receipts under
`lab/`. These files are ignored by Git. Xcode may also create a local
Cloud manifest inside the project. Leave that file out of commits.

These checks cover synthetic workspaces, unsigned comparisons and
simulator behavior. They do not cover a production identity provider,
physical hardware, distribution signing or store submission.
