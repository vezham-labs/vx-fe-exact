# RC.6 internal framework review

Use one frontend commit for QA, the unsigned comparisons and the final recovery run. A comparison verifies the build. It cannot approve a product, a restore version or a release channel. Keep the older [pilot evidence](./v1-builds.md) attached to its original commits.

The [framework review](./rc6-review.md) and [frozen revisions and checksums](./rc6-baseline.json) describe the RC.6 baseline. The [v1.0 decision](./qualification.md#internal-approval) records the later approval of Todos, Notes and offline CRM.

## Verified candidate

**[`bdc15397`](https://github.com/vezham-labs/vx-fe-exact/commit/bdc1539747afa0fcdaba42c619c811a5503cf5ad) passed the approved internal RC.6 checks.** The infrastructure and framework interfaces are frozen for the first internal product group. This result covers the source revision above. Documentation changes have their own QA run.

[Frontend QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53011680971) passed. React Doctor scored 91 against the unchanged minimum of 90. The following comparisons used the same frontend commit and the first attempt of each listed GitHub run.

| Platform      | Evidence                                                                                          | What matched                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web           | [GitHub Actions 53011711516](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53011711516) | Normalized output for Todos, Notes and CRM                                                                                                                |
| Android       | [GitHub Actions 53011703870](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53011703870) | Two independent release builds each of Todos and Notes                                                                                                    |
| macOS and iOS | ConnectedTodos, Xcode Cloud build 11, Xcode 27.3 (27C47)                                          | Two Apple silicon actions compiled both apps for both platforms. The verifier checked eight distinct compilation IDs and compared the payloads and UUIDs. |

[GitHub's macOS attempt](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53011687554) ended before the first sample received a runner. The maintainer selected Xcode Cloud for Apple builds. The [queued Mac fallback](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53019278535) stopped before it acquired a runner. Both Apple results come from Xcode Cloud. After Apple verification, the [GitHub iOS run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53011696364) stopped before a second sample. The incomplete GitHub Apple runs supply no evidence for this verdict.

### Rejected Apple comparison

Build 10 completed both actions, but the verifier rejected the pair. Todos matched on both platforms. Notes matched on macOS. For iOS Notes the inputs and non-executable files matched. The 8,025,120-byte executables had different hashes and UUIDs. Of 78 recorded sections across the two apps, only `__TEXT,__stubs` and `__TEXT,__objc_stubs` differed. The same two Notes binaries appeared in [build 7](./v1-builds.md#apple-comparison).

Build 11 used **Start Build** on the unchanged revision. All 78 recorded sections matched between actions, including both Notes stub sections. Only this pair contributes to the Apple verdict. Retain both rejected logs and investigate the intermittent link difference before signed release. A matching repeat does not resolve the cause.

### Comparison digests

Use these SHA-256 values to identify the verified outputs. The web digest covers all three sites together. Each other digest describes a single product on one platform.

| Platform | Product              | Digest                                                             |
| -------- | -------------------- | ------------------------------------------------------------------ |
| Web      | Todos, Notes and CRM | `9610c20365dcfea4b7387cb90fdb0bdbdef17bba798815b953b8448a66dcc8d7` |
| Android  | Todos                | `9ef2fcf7203a9fd2c2a94b827650f9b02d853a53a43c29a70d3ce47f4c0d869b` |
| Android  | Notes                | `0258684fb85c62191721960d6fde731b1345fec2c54476539bfd4f6d8cab0498` |
| macOS    | Todos                | `bb111edccf8bd8f12ed54692a8c7b4a2161e54769495465b29db070c2727e7fb` |
| macOS    | Notes                | `bf9bef4d9a02315baf1842bbd18c32f1817de7a64e0bbf3e2e70b03023bad4a0` |
| iOS      | Todos                | `c2352373d685fd600fecb41568817b10990b78fa102d9ecc4f74e498de2a2ddf` |
| iOS      | Notes                | `622c02502325d73bee278f711e4323cd03a2cc4c7585c6ccdf29e217ef7598fe` |

The uncached `@vx:verify:rc-builds` check confirmed QA before and after collecting the reports. The SHA-256 of `comparison.json` is `de209b7eaf81f4d21049edde54df76a95378fa2aedf260ee89b4b72cc9cb26ca`. The private review archive contains the provider reports, original Apple post-build logs, selected local test results and recovery report. Keep the archive in restricted storage. Its contents can include provider identifiers.

### Recovery on the frozen frontend

Both Chromium and AppKit repeated the downgrade, re-upgrade and lost-reply checks against the same two Go service builds. A queued edit stayed private across an account change and produced one note revision and one receipt. The Go recovery report has SHA-256 `c19d1c77a79ea41e1bb19231dd3636d459c7c305afbc35f7b493afc2653af385`. Use [the service procedure](./service-recovery.md) with the reviewed versions and local identities.

## Locked inputs

- Keep Exact 3 at `c4ad19469dad4a860ec2389223e894a86c683187`, host protocol 3, the schema 2 [registry](./registry.md) and the existing adapter and release formats. The [compatibility matrix](./compatibility.md) records configured deployment targets separately from tested versions.
- The [Vx Native CLI source](https://github.com/vezham-labs/vx-fe-cli/tree/ccb36da030eb92e65756affad62df98fa144d8b4/packages/cli/native) is pinned at 27.2.0. Use [the clean setup](./exact/generator.md#generate-a-pair). Its [GitHub QA](https://github.com/vezham-labs/vx-fe-cli/actions/runs/53007974650) passed. One frozen install with no CLI checkout retrieved and verified the plugin twice. Keep the CLI Git pin together with its version.
- [Shared services](./services.md) own the browser session and IndexedDB transaction boundaries. Products own domain data, replay semantics and the generated API clients. Native providers keep their existing scoped storage and transport. Do not change a permission, identifier or replay format without a migration and negative test.
- Defer performance tuning, comparative timings and device benchmarks until the maintainer reopens that work. A launch failure, stuck task, data leak or lost edit blocks qualification immediately.

## Local review

| Scope           | Evidence for the implementation                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RC.3 onboarding | The 16 CLI tests passed. Grouped Expenses generated React and Contract, a typed connected starter and four jobs. Repeated registration and migration preserved custom code and both identifiers. Repeating creation refused the existing directory. The generated example is an onboarding test. It does not authorize a finance API or implement expense accounting.                                                                                                           |
| Native Go       | Generated Check Ins passed two engine and two Chromium scenarios. The Mac process switched four projects, applied Contract and TypeScript edits and rejected an unregistered selection across six revisions.                                                                                                                                                                                                                                                                    |
| RC.4 services   | The browser checks used the local issuer and real Go API. They covered both products, roles, changing login generations, cancellation, expiry, conflict resolution and replay. CRM's compare-and-swap now accepts an unchanged value if the expected revision still matches. All 34 migration checks passed.                                                                                                                                                                    |
| Recovery        | Two builds of the reviewed Go candidate matched. [Service rollback](./service-recovery.md) passed baseline, upgrade, downgrade and restore. The browser kept the unsent edit private through the previous service and a different editor. Repeating a lost receipt produced one note revision. The connected AppKit probe passed 14 launches. The separate Mac rollback exercise passed 11 launches, two service downgrades and a lost reply with one revision and one receipt. |
| RC.5 controls   | [Shared controls](./controls.md#rc5-internal-checks) passed Chromium 158.0.8127.18 and macOS 27.2 checks. The browser checks include keyboard input, large text, Arabic direction, contrast, reduced motion, decimal currency display and time-zone rollover. The preview host passed 69 tests including safe diagnostics.                                                                                                                                                      |
| Release tooling | The 211 release tests passed. The isolated orphan audit found zero unused files or package cycles. It separately reports 38 existing workspace diagnostics.                                                                                                                                                                                                                                                                                                                     |

The maintainer [approved the internal matrix](./compatibility.md#rc6-review-scope). All 16 strict checks on the four registered projects passed. [First QA run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53010829595) rejected `ab62bdf4` with React Doctor at 88 against a minimum of 90. That revision is superseded. The correction validates the decoded CRM role and handles a missing calendar day before the locale assertion. Keep its comparisons separate from the replacement candidate. Two React Doctor warnings remain in the CRM UI and simulator observer.

## Freeze and compare

Run the [release plan checks](./stable.md) and the [browser and Mac recovery procedures](./service-recovery.md) in a clean checkout. Review the exact commit and keep it on `timeline` for the comparisons. If a fix changes that commit, start a new set. Keep prior failure reports.

Use [the hosted workflows](./hosted-builds.md) for web and Android. Use the [combined Xcode Cloud build](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon) under the [build provider policy](./stable.md#build-providers). Keep both Apple samples in the same manual build. Preserve both Notes iOS linker logs if the executable or UUID differs. Never strip UUIDs or mix actions between builds.

Run the following from the candidate checkout. Set each GitHub reference to `runID.attempt` from its successful run, including ordinary frontend QA. Use a new private directory with an existing parent. Set `VX_RC_APPLE=xcode-cloud`, leave `VX_RC_MACOS` and `VX_RC_IOS` unset and supply the workflow, product, build IDs and two original log paths from the Apple procedure.

```sh
export VX_RELEASE_COMMIT="$(git rev-parse HEAD)"
export VX_RELEASE_REPORTS="$(mktemp -d)/verified"
pnpm nx run @vx:verify:rc-builds --skipNxCache
shasum -a 256 "$VX_RELEASE_REPORTS/comparison.json"
```

The [verifier](../../tools/release/rc-builds.mjs) requires `VX_RC_QA`, `VX_RC_WEB`, `VX_RC_ANDROID` and the selected Apple inputs. It checks QA before and after collecting the provider reports. The GitHub verifier checks job provenance, source, attempts, archive hashes, reports and comparison logs. The Apple verifier checks distinct compilations, action identity and both products. Only a complete match writes `comparison.json`. Preserve it, its report directories, the original Apple logs if used and the recovery results in restricted team storage by commit. Record the reviewer, retention period and restore owner. Keep raw logs, binaries, credentials and customer data out of this repository.

## Before stable

The maintainer completed the internal review on 1 January 2027. For any broader rollout, use the limits below.

The platform owner reviews build and host compatibility. Product owners review recovery, access control, localized data and accessibility. Keep the comparison and these approvals separate. Existing simulator results describe their original kits. A compiler check cannot renew a simulator result. Older runtime coverage, hands-on VoiceOver and TalkBack checks, real tenants, signing, distribution, hardware and product promotion require separate evidence. Use [the rollout policy](./stable.md#support-boundaries) before extending the supported matrix.
