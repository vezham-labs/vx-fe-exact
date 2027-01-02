# Vezham Native

**Vezham Native v1.0 is stable for internal use with Todos, Notes and offline CRM.** The [maintainer’s decision](./qualification.md#internal-approval) covers the tested Exact 3 clients. Save Notes before switching versions. Pause CRM edits during rollback until the durable client is back. Performance work remains deferred.

Start with the [v1.0 record](./v1.0-internal.json), [release plan](./stable.md), [product registry](./registry.md) and [compatibility matrix](./compatibility.md). The [RC.6 framework lock](./rc6-review.md) preserves the engineering baseline. The [rollout record](./rollout.md) covers recovery exercises and measurement methodology.

**Development baseline.** [Vezham Native v1.2](./playground.md#development-lock) locks the paired Playgrounds, web generator rules and Mac review workflow. The [v1.1 engine](./upgrades.md) stays at Exact `55ff8f57`, protocol 3 and Vx Native CLI 27.2.0. Use [the pinned v1.0 checkout](./upgrades.md#recover-v10) for the approved clients. Keep the two SDKs and host caches separate.

**Internal verification.** The [lock record](./v1.2-development.json) identifies the exact source and test scope. The [v1.2 mobile Playground](./playground.md#mobile-playground-results) passed all 16 phases on the iPhone 17 Pro, iPad Pro, Duo and Android emulator. The [standalone recovery results](./playground.md#v111-standalone-qualification) cover earlier client revisions.

## Start here

1. Set up the [pinned engine](./exact/migration.md#run-the-local-pilot) and [Vx Native CLI](./exact/generator.md#generate-a-pair). A new machine uses `pnpm nx run native-go:setup-cli`. Run `pnpm nx run native-go:doctor` and `pnpm nx run native-go:inventory` from the workspace root.
2. Use the [daily Nx commands](./exact/defaults.md) for React, Contract and the standalone Mac app. Check the [control catalog](./controls.md) and [shared product rules](../cli-template-baseline.md#products-with-a-react-site-and-an-exact-app).
3. Use [Native Go on Mac](./exact/native-go.md), the [iOS and Duo simulator guide](./exact/native-go-ios.md) and [Android emulator guide](./exact/native-go-android.md) for isolated edits. [Standalone lab builds](./exact/mobile-lab.md) verify persistent data. Matching compiler targets alone do not verify an installation.
4. Compare [the web apps](./web-release.md), [Mac builds](./exact/mac-release.md), [iOS archives](./exact/ios-archive.md) and [Android artifacts](./exact/android-compare.md). Verify the [hosted reports](./hosted-builds.md), [Go recovery procedure](./service-recovery.md) and [native rollback kits](./native-recovery.md).

## Project layout and Nx commands

[Review macOS beside React in Ark](./mac-review.md) with `pnpm nx run @vx/native-kit:review-mac --product=playground --output-style=stream`. Use a registered product key to build its Mac app on `vezham-lab-mini` through Rex.

Use [Vx React CLI for every web app](../cli-template-baseline.md#web-apps-in-vx-fe-exact). The paired native generator delegates the web project to that CLI. The [side-by-side Playgrounds](./playground.md#compare-react-and-native-playground) show how one TypeScript package serves both views. Use Exact's browser renderer only to inspect and test Contract.

Keep `apps/<product>` and `apps/<product>-native` adjacent. For grouped apps, preserve the [category rules](../application-categories.md). Keep shared TypeScript in `packages/vx/products/<product>` as `@vx/<product>`. Use `pnpm nx run <product>:dev` for web and `pnpm nx run <product>-native:dev` after preview registration. Use `pnpm nx run <product>-native:mac` for standalone development.

| Reference                                                       | Exercise                                                                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Todos](../../../apps/todos/README.md)                          | Compare [React and Go](./connected-todos.md) with [Exact data recovery](./exact/connected-todos.md).     |
| [Notes](./exact/notes.md)                                       | Check saved notes, local storage and adaptive editing.                                                   |
| [Reminders](../../../apps/reminders-native/exact3/app.contract) | Check an independently registered, offline Contract.                                                     |
| [CRM](./crm.md)                                                 | Check [offline drafts](./crm.md#offline-drafts). Run the [connected lab](./connected-crm.md) separately. |

## Names and identifiers

Use Vezham Native for the framework, Vezham Native Go (Native Go on the home screen) for the internal client and Vx Native CLI (`@vx-cli/native`) for Nx generators. The development host uses `app.vezham.native.go.exact3` and protocol 3. Inspect each product's `vezham.json` for platform IDs. Reserve historical IDs to protect existing installations. Do not derive a shipping ID by stripping a suffix.

## Package ownership

Product teams own their views, rules and release channels. The platform team owns compatibility, controls, CLI, testing and builds. Keep `@vx/*` workspace-private and reserve `@vezham/*` for published packages. Use `@vezham/react` and local CSS on web. Keep `@vezham/react-v3` and `@vezham/styles-v3` as the alias boundary for the current HeroUI packages and future forks. Use HeroUI Native and Pro as design references. Native controls come from `@vx/native`.

## Target architecture

Compose Contract views over shared TypeScript rules. Use UIKit for iPhone, iPad and Duo, AppKit for Mac and SwiftUI for specialized integrations. Prefer system materials and controls. Use the stock Android renderer with focused Kotlin modules. Compare a Compose form and searchable list on equivalent builds before a renderer change. Use Go and generated clients for service contracts. Reserve Rust for the runtime and measured bottlenecks.

## Client and service contracts

Keep mutable session state and storage behind per-product adapters. Isolate workspace and identity keys, apply authorization on every operation, and preserve operation IDs across retries. Propagate typed failures to the UI. Public preview sessions start fresh. Actual data stays in standalone clients. See [connected CRM](./connected-crm.md) for examples.

## Desktop platform policy

**Use the React PWA first on Windows and Linux.** Every product supports the
browser. Offer standalone installation where the browser supports it. Keep
macOS on the Apple native path. Leave Windows and Linux native builds out of
the default Vx Native CLI template, Native Go and the release matrix.

Test keyboard navigation, accessibility, installation, relaunch, updates and
network loss on the browsers each product supports. For offline workflows, test
that edits survive a restart and synchronize after reconnecting. A manifest and
offline page alone do not guarantee that behavior. [Todos](./exact/README.md#how-todos-works-today)
still keeps its list in memory.

A product team can request a native build for one OS when a required workflow
fails in the PWA. Examples include unattended file synchronization, integration
with a specific POS device or a managed desktop service. Document the failing
scenario, customer need and browser tests. Pilot that workflow on the relevant
[Exact host](https://github.com/expo/exact#readme), reuse the shared TypeScript
rules and measure the result on real hardware.

Approve the exception only for that product and OS when the pilot meets the
requirement and the team owns packaging, signing, updates, accessibility tests
and support. Keep other products on the PWA. Add shared desktop adapters only
when another product needs the same integration.
