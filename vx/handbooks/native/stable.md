# Vezham Native v1.0 internal stable

Use the [frozen frontend and SDK](./upgrades.md#recover-v10) to reproduce this decision. The [v1.2 development lock](./playground.md#development-lock) records its own checks and the earlier simulator evidence.

On 1 January 2027 the maintainer approved **Todos, Notes and offline CRM** under the [internal operating limits](./qualification.md#internal-approval). The [acceptance record](./v1.0-internal.json) identifies the exact clients. `vezham-native` owns rollback. The [RC.6 framework lock](./rc6-review.md) remains unchanged. Performance work stays deferred.

This decision covers the tested web, Mac, iOS simulator and Android emulator configurations. Keep Reminders and the connected CRM lab outside the approved group. New products and changed builds require their own [qualification](./qualification.md#evidence-rules). Customer distribution requires a separate review under the [support boundaries](#support-boundaries).

## Branch and recovery policy

Keep the maintained engine and commands on `timeline`. Use `legacy/exact2` in each repository for read-only historical source and the old runbooks. Use the links below to review a historical implementation without installing anything. The archive tips were verified against GitHub at retirement.

| Repository | Archive                                                                        | Frozen commit                                                                                            |
| ---------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Frontend   | [legacy/exact2](https://github.com/vezham-labs/vx-fe-exact/tree/legacy/exact2) | [`6a1dc5ac`](https://github.com/vezham-labs/vx-fe-exact/commit/6a1dc5acb1b224a9b261848a9583a02eb0ca9bf4) |
| Vx CLI     | [legacy/exact2](https://github.com/vezham-labs/vx-fe-cli/tree/legacy/exact2)   | [`c547e03`](https://github.com/vezham-labs/vx-fe-cli/commit/c547e03f7365675d30669bb905c90c106f2ec20b)    |

Keep the branch at that commit. Do not check it out for daily work, change it, merge it back or load its runtime. Verify either branch from any machine with Git.

```sh
git ls-remote --heads https://github.com/vezham-labs/vx-fe-exact.git refs/heads/legacy/exact2
git ls-remote --heads https://github.com/vezham-labs/vx-fe-cli.git refs/heads/legacy/exact2
```

After a Mac replacement, start from a fresh `timeline` checkout of [vx-fe-exact](https://github.com/vezham-labs/vx-fe-exact/tree/timeline). The frontend pins a published CLI commit. Use the [Exact setup](./exact/migration.md#run-the-local-pilot) and [CLI setup](./exact/generator.md#generate-a-pair). Recreate dependencies with pnpm and `native-go:setup-cli`. Do not transfer an old `.exact` checkout, a developer home directory, local branch or reflog. Publish reviewed source revisions and confirm CI can retrieve them before retiring a build machine.

Archive product data separately. Keep the schema converters, private test fixtures and reserved app IDs. Run compatibility tests on copies in disposable homes. Some historical SQLite exercises require a previously built, verified client. Store such binaries privately with their digests and retrieval instructions. If the artifact is unavailable, mark that historical exercise unavailable. Normal development requires only Exact 3. For a new release, restore the last compatible Exact 3 app, renderer, API and schema together. Check a pending edit after restart and verify that a retry commits once.

## RC.1 verification

The tested code is [frontend `3b539fc7`](https://github.com/vezham-labs/vx-fe-exact/commit/3b539fc70e2d2a871dc8a13c107e9d4a6e8542d2) with [Vx Native CLI `f07af03`](https://github.com/vezham-labs/vx-fe-cli/commit/f07af03f3dd0fb975cb250cfdb927d5f786966ae). The [Notes reference sync](https://github.com/vezham-labs/vx-fe-exact/commit/c1fb81f5214ab1a9863819dfd4626548d377065c) changed only TypeScript project references. [CLI QA](https://github.com/vezham-labs/vx-fe-cli/actions/runs/52991837737) passed. Use the GitHub checks for the exact frontend revision you deploy.

| Check               | Result                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository handover | Both GitHub archives matched the table above. A disposable export used its own frozen pnpm install with the existing package cache, a fresh CLI fetched by commit and the pinned Exact 3 compiler. Setup, doctor, generation, registration, upgrade and inventory passed without an old runtime checkout or a sibling CLI repository. |
| Project boundaries  | All 22 Nx projects formed an acyclic graph. The Fallow dead-code check reported zero findings, including zero unused files, unresolved imports and package cycles.                                                                                                                                                                    |
| Host and release    | 64 host tests, 14 checks with Reminders registered, 209 release tests, 34 migration tests and seven launcher and handbook checks passed. The exported Apple simulator kit resolved its relative imports across 18 modules.                                                                                                            |
| Products            | Todos, Notes, Reminders and CRM each passed the four local Exact checks below. All 84 shared product tests, the four TypeScript entry checks, Nx reference sync, scoped lint and formatting passed.                                                                                                                                   |

The gates above cover source, compiler, engine, packaging and tool behavior. The Apple and Android checks do not install a build. Keep the earlier simulator and build evidence attached to its original revision. Run the RC.6 device and build checks again before promotion.

### Keep the dependency graph acyclic

- `@vx/native-kit` at `vx/tools/native-kit` holds reusable compiler, receipt and simulator helpers. Keep this Nx project independent of products, the Native Go app and the release runners.
- Native Go depends on each registered native product. A product can import the shared helpers. Keep host orchestration out of product code. Put cross-project test entry points in `@vx/acceptance` at `vx/tools/acceptance` when they need both product and workspace test code.
- `native-go:inventory` checks the actual Nx project graph, including implicit and dynamic dependencies, on every QA run. The package audit separately looks for unreferenced modules and package cycles. A check at only one level missed a cycle across the shared tools and product projects.
- Exact resolves `local/<module>` from the app and stages `@vx/native` from its manifest. The host tests check those declarations against module files and Contract controls. Keep the Fallow entry list specific to actual CLI, CI and staged test runners.

### Reproduce the local checks

Start with [the engine setup](./exact/migration.md#run-the-local-pilot), [the CLI setup](./exact/generator.md#generate-a-pair) and [the three pinned Android libraries](./exact/android-providers.md). Keep `VX_EXACT3_LIBS` set for the Android targets. Run from the frontend root.

```sh
pnpm nx sync:check
pnpm nx run native-go:inventory --skipNxCache
pnpm nx run native-go:test-host --skipNxCache
pnpm nx run native-go:test-launchers --skipNxCache
pnpm nx run todos-native:test-exact3-migration --skipNxCache
pnpm nx run @vx:test:release --skipNxCache
pnpm nx run-many -p todos-native notes-native reminders-native crm-native \
  -t check-web check-native check-ios check-android --parallel=2 --skipNxCache
```

## RC.2 verification

The [shared registry and platform jobs](./registry.md) define the product and build inputs for RC.3. The [registry](https://github.com/vezham-labs/vx-fe-exact/commit/00ec92326dce5502d768ec03d8f6416fba27a474), [provider changes](https://github.com/vezham-labs/vx-fe-exact/commit/395de56037ace8c881df29d733382699884d4467) and [workflow](https://github.com/vezham-labs/vx-fe-exact/commit/20eba0b2116371783863b4dbfea4f2555ba99df2) were verified locally. Use the GitHub QA result on the published revision for the hosted workspace check.

| Gate             | Evidence                                                                                                                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery        | Four pilots produced 16 platform jobs. A fixture with 60 additional grouped apps plus the two built-ins produced 248 jobs. Two freshly generated apps exposed all eight Nx targets without a workflow edit.                                                                      |
| Build adapters   | All 16 pilot compiler and engine checks passed. Staged file digests matched across 13 builds after separating host and runtime grants and restoring the workspace aliases.                                                                                                       |
| Account recovery | Apple and Android provider harnesses passed with a local test issuer and the Go API from `27-vx-be`. Checks covered membership, revocation, credential failures, private SQLite, queue replay and rollback. These are host tests, separate from simulator and hardware evidence. |
| Regression       | 68 Native Go tests, seven launcher checks, 209 release tests, 34 migration tests and four product binding tests passed. The CLI rehearsal, Nx sync, scoped lint, formatting and isolated dead-code audit passed.                                                                 |
| Platform worker  | The local planner produced a CRM web job. The worker revalidated the job, ran `crm-native:check-web` and wrote the receipt at `20eba0b2`. The manual hosted check workflow requires a separate dispatch.                                                                         |

The framework and infrastructure come first. Keep the registry, preview isolation, capability policy, SDK pin, job contract and recovery format stable. Coordinate changes with affected products and provide a migration test. Use one frozen revision for each comparison. Rerun the checks when an implementation input changes.

Defer performance tuning and comparative benchmarks until the maintainer reopens performance work. Keep existing smoke tests, crash checks, accessibility, data isolation and recovery on the critical path. A data-loss risk, a hang or a failure to start blocks the candidate. Record launch, memory, editing, scrolling and offline catch-up baselines on comparable hosts in the performance follow-up.

## Work through stable

| Phase | Change                                                                                                                                                                                                                | Evidence required to advance                                                                                                                                                                                                                                                               |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RC.1  | Retire the old engine, generators, launchers, preview protocol, packaging and CI. Separate shared test code from products. Correct the entry points used for the orphan audit.                                        | No executable legacy route, no package cycles, and passing CLI, host, launch, migration and release checks. Verify the active instructions and inspect each unused-file finding.                                                                                                           |
| RC.2  | Use a validated `vezham.json` inventory for builds, previews, capability checks and release records. Replace source-text substitutions with explicit build adapters for identity, storage, transport and environment. | Record the owner, app IDs, supported SDK range, grants, preview, channel, approved build and rollback build. Generate per-platform jobs for an additional product without editing shared workflows or product lists. Reject incompatible capabilities and IDs.                             |
| RC.3  | Package and pin Vx Native CLI. Generate React, Contract, `@vx/native` controls, product rules, test drivers and release configuration together. Provide local-only and connected templates.                           | Install in a clean workspace from durable sources. Generate, register and upgrade a grouped product twice. Preserve code and IDs. No manual symlink, developer home path or pre-existing checkout should be required for acceptance.                                                       |
| RC.4  | Extract reusable identity, storage, sync, permissions and typed API boundaries as consumers require them. Keep domain policy in the product.                                                                          | Test two products, independent accounts and organizations, downgraded roles, cancellation, logout, expired sessions, interrupted migration, conflicting edits, lost replies and previous API clients. Verify queue isolation and replay after upgrade and rollback.                        |
| RC.5  | Add privacy-conscious diagnostics. Defer tuning until the framework is locked. Review localized strings, currencies, dates, time zones, RTL, input and accessibility.                                                 | Check for crashes and blocked flows. Exercise large text, focus, keyboard, reduced motion, contrast and assistive technologies. Cover the oldest supported and current OS or narrow the declared support. Record owners and exceptions.                                                    |
| RC.6  | Freeze a candidate and rerun independent builds and recovery.                                                                                                                                                         | Match the two unsigned payloads on each platform for one revision, including UUIDs. Retain the Notes iOS link logs if the discrepancy recurs. Test the shared host, each affected client and rollback with an unsent edit. Require an approved compatibility matrix and portable evidence. |
| 1.0   | Approved for internal use on 1 January 2027.                                                                                                                                                                          | [Todos, Notes and offline CRM](./qualification.md#internal-approval) passed the comparisons and recovery exercises. Review each additional product separately.                                                                                                                             |

## Acceptance product

Grouped Expenses exercises onboarding in the generator suite. Use it for the next independent product test. Generate it from the released CLI in a clean workspace. Cover currency rounding, localized forms, permissions, filtered lists, offline edits, conflicting updates and workspace switching. Share the TypeScript rules between React and Contract. Verify web, Mac, iPhone, iPad, Duo across four hinge positions and Android. Test Native Go switching and a standalone build and rollback. Record any framework or shared pipeline edit required to add it as an onboarding defect.

## Build providers

Use the [three-product qualification procedure](./qualification.md) for internal v1.0. The RC.6 comparison remains available for historical checks.

Use Xcode Cloud for this project's Apple builds until the maintainer changes this decision. Keep GitHub Actions for QA, web and Android. The lab Mac runs the simulator kits. Keep local development and recovery checks on the developer Mac.

The [combined unsigned workflow](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon) covers macOS and iOS device archives for Todos, Notes and registered offline CRM. It produces comparison reports. It cannot supply a signed app or a Native Go simulator kit. Reuse verified simulator kits within their tested scope. Use the [dedicated Native Go workflow](./exact/native-go-ios.md#xcode-cloud-upgrade-kit) for new preview kits. Use the [private Xcode Cloud recovery workflow](./native-recovery.md#build-and-collect) for replacement standalone Mac and simulator kits.

If the required workflow or compute is unavailable, keep that build pending. Record the missing capacity or workflow. Changing providers or upgrading the plan requires a separate decision. Use the GitHub Apple workflow instructions in earlier runbooks only when reviewing historical evidence.

## Support boundaries

- Keep Native Go internal, with one isolated preview session per project. Keep credentials, production storage, real network grants and signing out of previews. Use a separate standalone build to test those capabilities.
- Follow the [build provider policy](#build-providers). Keep the lab Mac available for simulators. Check capacity and target ownership before using a shared machine. Verify simulator packages separately from release artifacts.
- Apply Nx affected checks for product edits. Run the host switching suite, compatibility tests and affected client smoke tests for shared changes. Require at least 90% of inventoried screens to pass an SDK redesign unchanged before broad rollout. Count untested screens in the denominator.
- Simulator qualification is the agreed internal scope. Record hardware feedback separately. Customer deployment has separate gates for an approved identity tenant, OS credential storage, deployment topology, signing, private artifact handling, physical verification and store compliance. The Go reference holds active browser sessions per process. Validate revocation across instances before adding replicas.
- Keep release records and test evidence in durable, access-controlled storage keyed by source revision, toolchain, app ID, build profile and digest. Include reproduction steps, known failures, approvals, retention and restore instructions. Never store credentials, customer data or private build kits in Git.
