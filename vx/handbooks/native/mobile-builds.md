# Centralized mobile builds

Use [Native Go](./native-go.md) for internal previews. Build its simulator kit
on GitHub Actions and drive it on the second Mac. A real iPhone needs a distinct
device kit and private signing. Use [Ad Hoc installation](./adhoc.md) for a remote
tester or a development build for connected-device diagnostics. Reserve [TestFlight](./ios-builds.md) for product betas.
The [private preview worker](./native-go.md#private-preview-proof) runs locally.
The [SSH option](./native-go.md#remote-nx-preview-target) awaits a provisioned worker.
[Private HTTPS](./native-go.md#private-https-on-a-prepared-worker) needs a trusted
endpoint and a matching client. The shared build queue and account service are planned.
See the [rollout](./rollout.md) for acceptance tests.

```text
Developer Mac                         Central infrastructure
  React web, local CSS
  macOS, local Exact
  Nx dev target ── source edits ─────► Preview worker per session
                                       └─ Plan, logic and assets ─► Native Go

  Nx build target ── build request ──► Build queue
                                       ├─ macOS workers   ─► iPhone and iPad builds
                                       ├─ Android workers ─► Android builds
                                       └─ Release jobs ───► Isolated signing ─► Product builds
```

Keep web and macOS builds available locally. During Phase 1 the second
Mac temporarily runs an existing simulator. Keep mobile compilation, signing
and build caches on workers. Move simulator and emulator coverage there as
capacity becomes available. The goal is to use a physical device without a local
mobile build or simulator installation. A remote preview still needs a reachable service.

| Change                                                              | Work on the server                                             | Device action                                |
| ------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------- |
| Contract, supported TypeScript, theme values or assets              | Recompile affected preview inputs and check compatibility.     | Reload the open project.                     |
| Another compatible product                                          | Start its session and reuse the verified host.                 | Scan its QR code or select a recent project. |
| New shared Swift, Kotlin or Rust code, renderer or incompatible SDK | Build and test a new client for affected platforms.            | Install the compatible Native Go version.    |
| Product-specific module, identity or entitlement                    | Produce a dedicated signed development build for that product. | Install it and test the real integration.    |
| Store release                                                       | Build, sign and verify that product from its release revision. | Test the release candidate under its own ID. |

## Operating the build service

- **Separate jobs.** Run live previews without signing privileges. Use macOS
  workers with Xcode for Apple and workers with the pinned JDK, SDK and NDK for
  Android. Use [registered Apple development devices](https://developer.apple.com/help/account/provisioning-profiles/create-a-development-provisioning-profile/)
  and [Android signing](https://developer.android.com/studio/publish/app-signing)
  for internal builds. Isolate production signing from preview and test jobs.
- **Build only what changed.** Use the Nx dependency graph and the native manifest
  to include shared sources and host changes. Record product, commit, platform,
  SDK, Exact revision, native inputs, signing identity and artifact digest. Reuse
  verified outputs only for matching inputs. Give each session its own workspace
  and expire inactive workspaces and old caches under a storage budget.
- **Release independently.** Keep each product's permissions, IDs, signing
  configuration, version and store artifacts separate. Exclude preview URL
  handlers, debugging tools and development credentials. Keep a known-good
  client build and compatible server version available for rollback.
- **Measure the result.** Track time from save to display, first preview time,
  queue wait, clean and cached build times, disk use and native builds per change.
  Record a baseline with Todos. Set team budgets before widening the rollout.
