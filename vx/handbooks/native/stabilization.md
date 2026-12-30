# Vezham Native v0.9.5 stabilization

**Active milestone.** Make it possible to add a 51st product without editing the engine, host source or shared build workflows. Keep changes local during this phase. The [Exact 3 default](./exact/migration.md) is verified. The [v1.0 release checks](./rollout.md#10-release-and-roll-back-the-first-cohort) remain open.

## Architecture decisions

- Product teams own `apps/<product>`, `apps/<product>-native`, their release channel and the private `@vx/<product>` rules in `packages/vx/products/<product>`. Keep client logic in TypeScript. Use Rust for the engine and measured bottlenecks.
- Web uses React, `@vezham/react` and local CSS. Keep `@vezham/react-v3` and `@vezham/styles-v3` as the current HeroUI v3 aliases until the OSS forks are ready. Use Exact web for separate Contract checks. Windows and Linux use the PWA first. Record product-specific exceptions with an owner and acceptance test.
- Native apps use Contract with the pinned Exact 3 adapter. Use UIKit for iPhone, iPad and Duo, AppKit for Mac and SwiftUI for specialized integrations. Let system controls provide platform materials, including Liquid Glass. Start Android with stock Exact and targeted Kotlin modules. Compare a Compose form and searchable list on matching builds before any renderer change. Require accessibility, input, performance and upgrade evidence.
- Keep `@vx/*` private and `@vezham/*` for published libraries. Extract shared runtime, testing, auth, permissions, API, storage, sync, telemetry and design tokens incrementally. Keep domain decisions in the product. The platform team owns compatibility, generators, host, shared controls and build services.
- Keep Exact 2 frozen behind explicit rollback commands. Preserve old databases and archives. Retain the last compatible Exact 3 app, API, schema and renderer together. Prefer upstream improvements and a small tested adapter over a permanent fork.

## Order of work

1. **Registry and Vx Native CLI.** Make one validated product definition drive discovery, Nx dependencies, allowed preview modes, application IDs and builds. Reject duplicate IDs and unsupported capabilities. Use distinct test and stable IDs under `app.vezham.*`. Start with the existing `@vx-cli/native:app` and `:register`. Verify a clean paired generation, repeat registration and collision handling. Standardize checks, add upgrade and environment diagnostics and pin the CLI for team use. Add screen, component, module, feature and typed service generators when the corresponding APIs stabilize.
2. **Runtime and Native Go.** Centralize the engine revision and protocol. Document the upstream file, owner, check and removal condition for each overlay. Compare candidate upgrades on the reference apps before changing defaults. Exercise 50 registrations, arbitrary compatible selection, larger payload limits, real Contract and shared TS edits, switching, rejected requests and reconnection. Preserve project isolation. Never load customer credentials into the shared preview host. Capabilities requiring new native code, real networking or persistent private stores use separate builds.
3. **Identity and data.** Use typed Go OpenAPI clients, system browser login, platform credential storage and server authorization on every request. Exercise editor, reader, nonmember, scope downgrade, expiry, revocation, sign-out, account and organization changes, entitlements and audit records. Key stored data and queued edits by product, environment, subject and workspace. Stop old workers before switching. Test lost acknowledgements, conflicting edits and interrupted migrations. Require transactional upgrades and rollback with one delivery of every retained operation. Benchmark indexed queries, incremental writes, pagination and bounded caches before replacing whole snapshots.
4. **CI and diagnostics.** Run affected product tests and shared-host smoke tests. Rotate the wider matrix and compare independent release candidates. Scope CI writes and package credentials to the steps that need them. Pin reviewed actions. Retain symbol maps, crash and performance evidence, redacted diagnostics, feature rollback switches and a compatibility report per release. Include toolchain versions, app IDs, grants, owner, build digest, API version and restore build. Preserve private reports outside Git.
5. **Verification before UI work.** Exercise React and Exact web separately and verify AppKit locally. On `vezham-lab-mini` via Rex use a matching verified kit for iPhone 17 Pro, iPad, dedicated Duo and Android. Use the [Apple](./exact/native-go-ios.md) and [Android](./exact/native-go-android.md) procedures. Respect shared lab capacity and existing sessions. Record compiler checks, simulation, real tenant access, signing and hardware separately. Repeat affected checks after the final UI task.
6. **Initial native design system, last.** Keep this work deferred until the other workstreams have passed. Start private in `@vx/native` and publish `@vezham/native` only after two independent consumers validate the API. Use HeroUI Native and Pro for interaction references. Build an internal catalog with reusable actions, forms, selection, dates, search, navigation, lists, tables, overlays, feedback, layout, account and offline states. Exercise light and dark appearance, localization, RTL, text scaling, contrast, keyboard, screen readers, focus, fold continuity and reduced motion. Track screen-specific changes across OS upgrades with a target of at least 90% unchanged screens passing.

## Verification and budget

Use GitHub Actions for Linux, Go, web and Android, and Xcode Cloud for Apple comparisons. Reserve the mini for simulation. The [two-product comparison](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon) took 59m 39s of combined action time. At that rate 25 pairs would approach the included 25 monthly compute hours. Check actual team usage before scheduling. Keep distribution artifacts private.

Proposed targets for qualification on representative hardware follow. Record cold and warm runs separately. Automation round trips and emulator samples are diagnostics.

| Measure                                      | Candidate budget                    |
| -------------------------------------------- | ----------------------------------- |
| Warm launch to usable UI                     | Under 1 s                           |
| Cold launch                                  | Under 2.5 s                         |
| Local edit to presentation                   | Under 100 ms                        |
| Compatible preview refresh                   | Under 2 s                           |
| Compatible project switch                    | Under 3 s                           |
| Replay of 100 queued operations              | Under 5 s on the controlled network |
| List workload                                | 10,000 records                      |
| Lost edits or duplicate committed operations | Zero                                |

## Following milestones

**v0.9.8** generates a CRM pilot with contacts, companies, search, filtering, sorting, 10,000 records, desktop tables, mobile lists, adaptive detail views, multiple workspaces, roles, attachments, activity history and offline conflict recovery. Reject product-specific changes to the shared host and CI. Qualify deep links, file sharing and localization first. Add push, background sync, camera, scanning, biometrics, widgets and charts only for products that need them.

**v1.0** requires a real non-production sign-in and API rehearsal, release signing and distribution, symbolicated diagnostics, accessibility and performance approval, an SDK upgrade rehearsal and verified restore. The [direct iOS route](./connected-todos.md#inspect-an-already-signed-app) still needs packaging qualification. Start with three products and expand in groups of five to ten after each owner approves the results. Keep physical beta feedback separate from internal simulator evidence.

## Evidence

The starting point is [the verified Exact 3 migration](./exact/migration.md#verified-migration-on-30-december-2026). Earlier mobile runs used the two-product sequence. Require fresh evidence for the new implementation.
