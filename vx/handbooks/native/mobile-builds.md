# Centralized mobile builds

**Exact 2 reference.** For Exact 3, use the [current build targets](./exact/defaults.md#mobile-builds).

Build the [Native Go](./native-go.md) simulator kit and development APK on
GitHub Actions. Use the [simulator lab](./live-simulators.md) for launch checks.
The developer Mac runs web, macOS and the preview worker. The dedicated mini
runs iPhone Simulator, then iPad Simulator, then the stock Android emulator.
Shut down each target before starting the next. Rex carries operator commands.
The worker sends live preview payloads over mutual TLS.

For [standalone Notes](./notes.md#verify-standalone-mobile-storage) and
Todos, use the [iOS simulator kit](./ios-builds.md) and
[Android lab kit](./android.md#run-standalone-apps-on-the-mini) from GitHub Actions. Verify the current suite
on each target and keep its result separate from Native Go previews.

For products that need offline storage and sync, use the
[connected simulator workflow](./connected-mobile.md). It exercises Todos
and Reminders on iPhone, iPad, the dedicated Duo and Android.

Collect physical device feedback from beta or public users after launch.
A physical iPhone needs a separately signed device kit. [Ad Hoc installation](./adhoc.md)
is optional for follow-up testing. Keep [TestFlight](./ios-builds.md) deferred.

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

The diagram shows the planned build service. Today the worker compiles
Contract and TypeScript changes locally using the cached Exact compiler.
Keep native mobile compilation and build caches on GitHub Actions.
A compatible source edit reuses the installed binary on the mini.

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
