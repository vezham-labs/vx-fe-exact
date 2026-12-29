# Android storage and sync on Exact 3

The standalone Todos and Notes pilots target Android 12 (API 31) and
64-bit Arm. Their [shared source staging](../../../tools/native/exact3-stage.mjs)
uses the same Contract and TypeScript as the [Mac pilot](./migration.md).
The checks below run on a development Mac. They leave APK builds to
GitHub Actions and Android UI verification to the simulator lab.

## Run the checks

Use the [pinned Exact 3 setup](./migration.md#run-the-local-pilot).
Keep the shell exports for `EXACT3` and `EXACT_TS_TOOLS_DIR`. The driver
`target/debug/exact-ts-build` is required. The Android check links it
into a private temporary directory alongside esbuild and the TypeScript
compiler. It does not modify either checkout or the pnpm installation.

From the frontend root, choose a library cache outside the checkout.
The prepare command downloads the three runtime libraries from Google Maven.
Repeat runs verify the cached files. The runner checks SHA-256 before staging any library. The targets need no Android SDK, Gradle or emulator.

```sh
export VX_EXACT3_LIBS="$HOME/Library/Caches/vezham/exact3-libs"
pnpm nx run @vx:prepare:exact3-android
pnpm nx run todos-native:check-exact3-android --skipNxCache
pnpm nx run notes-native:check-exact3-android --skipNxCache
```

For a full JVM rehearsal, use Node 24, JDK 17, `curl` and `unzip`. Set
`TODO_API_BIN` to the [local Go test API](./connected-todos.md#reproduce-locally).
The `jvm` configuration adds the Kotlin compiler, Android API classes
and desktop SQLite libraries from Maven Central and Google Maven.
Allow about 140 MiB for these [pinned libraries](../../../tools/native/exact3-android-libs.json).
Both prepare commands are explicit. The tests never install dependencies.

```sh
pnpm nx run @vx:prepare:exact3-android:jvm
pnpm nx run @vx:test:exact3-providers --skipNxCache
```

The [JVM runner](../../../tools/native/host-tests/jvm.mjs) compiles the
Kotlin operations first against the Android archive classes and again
against AndroidX's JVM libraries. It runs the staged `app.ts` adapters
with Node and passes module calls over private pipes to the JVM.
A [test context](../../../tools/native/host-tests/ExactModuleContext.kt)
supplies the store, clock and loopback port. The production Kotlin entry
points run the SQL and make HTTP requests to a disposable broker backed
by the local Go service. The runner closes its processes and removes its
temporary databases.

## Storage and session boundaries

[Android's SQLite version table](https://developer.android.com/reference/android/database/sqlite/package-summary)
lists SQLite 3.32 for API 31–33. [Strict tables](https://www.sqlite.org/stricttables.html)
require 3.37. The pilot pins [AndroidX SQLite 2.6.2](https://developer.android.com/jetpack/androidx/releases/sqlite#2.6.2)
to keep one schema on older and newer devices. Only the Arm64
`libsqliteJni.so` entry is declared in the staged manifest. The
[shared driver](../../../../packages/vx/native/exact3/android/PilotStore.kt)
keeps each app's database in its own `noBackupFilesDir`. Android can
expose the app root through `/data/user/0` while SQLite resolves it under
`/data/data`. The first emulator run returned `SQLITE_CANTOPEN` (14)
for the alias. The same packaged driver opened the canonical path.
Resolve only the app root, reject a redirected storage directory and
keep `SQLITE_OPEN_NOFOLLOW` on each database open. Each transaction
uses a fresh connection.

| Product                                                                                                   | Storage                                              | Behavior                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Connected Todos](../../../../apps/todos-native/exact3/connected/modules/todo-store/android/TodoStore.kt) | `app.vezham.todos.exact3.connected` · `todos.sqlite` | Initialize schema 2 on an empty store. For an existing legacy store, use the [offline converter](./connected-todos.md#convert-and-roll-back-a-disposable-copy) before copying the database into the pilot. Keep one in-memory session per Exact context. |
| [Notes](../../../../apps/notes-native/exact3/modules/notebook/android/Notebook.kt)                        | `app.vezham.notes.exact3` · `notes.sqlite`           | Keep schema 0 on read. Add the virtual revision on the first successful write. A stale writer must reread the notebook.                                                                                                                                  |

The default Todos lab accepts only the three local account and workspace combinations
from the [test broker](../../../tools/native/workspace-fixture.mjs).
The Kotlin provider sends requests only to `127.0.0.1:48786` and checks
the active session before returning a response. Only test data belongs
here. A production identity provider, HTTPS transport and device credential
storage still require separate verification.

## Standalone Android account checks

For signed-in workspaces, follow the [standalone account test](../connected-todos.md#verify-standalone-android-sign-in).
It uses the same pinned Kotlin and SQLite dependencies. The standalone
adapter at `064b1c4a` takes its identity from Go and keeps the bearer
inside Kotlin. The default `@vx:test:exact3-providers` target still tests
the loopback lab. Run both after a provider change. An APK, system
browser, device lock and Keystore require a separate Android test.

## Verification on 28 December 2026

The [recovery suite](../../../tools/native/host-tests/exercise.mjs) passed locally at `81f6a56`.

- A lost acknowledgement left one operation queued. After rollback and
  re-upgrade, its owner replayed the same ID and the server cursor stayed
  at one change. Bob saw Alice's shared edit and could not replay her queue.
- The provider refused a mismatched account, an expired session, a late
  reply after sign-out, a cross-workspace path and a revoked membership.
  A pending edit survived revocation. Three incompatible Todo stores
  remained byte-for-byte unchanged.
- A failed Notes upgrade rolled back. A stale write was refused. A simulated legacy
  SQL update changed just the body and the generated revision followed it.
  Trash, restore and rejection of a future schema also passed.
- The strict Exact checks, module inspection and Contract cases passed
  for both Android targets and both iOS targets. The fixtures check the
  control events separately from the JVM storage rehearsal.

## Repeat the emulator checks

Use the [standalone simulator workflow](./mobile-lab.md) to build the
Exact 3 APKs from the staged sources on a hosted runner.
The existing Exact 2 workflows and installed Native Go kits stay on hold.
For the disposable Todos build, verify that Exact's development-only HTTP
setting is enabled and run `node "$scripts/mobile-session.mjs" --android`.
Use `adb -s "$serial" reverse --no-rebind tcp:48786 tcp:48786` so the
HTTP Host matches the private broker. A busy port must stop the session.
Remove only the mapping created for this test. Never ship the lab transport or its cleartext setting.

Verify the APK package names, packaged native library and generated module
bindings. Exercise clean launch, restart, workspace changes, offline replay,
the old-store import and rollback in the Android emulator. Check the
minimum Android version separately. The JVM tests do not exercise Android's
app sandbox, system lifecycle, rendering or network policy.
