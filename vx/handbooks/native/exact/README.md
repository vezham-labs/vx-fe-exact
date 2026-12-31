# Exact integration

[Vezham Native](../README.md) uses Exact to render Contract screens. Follow
the shared TypeScript rules from the Todo reducer into both views, then use
the same behavior checks to evaluate an engine or renderer change.

For the [default commands](./defaults.md) and their acceptance checks, see the [Exact 3 migration](./migration.md),
[Native Go on Mac](./native-go.md), [Native Go on Android Emulator](./native-go-android.md),
[Native Go on iOS Simulator](./native-go-ios.md), [connected Todos](./connected-todos.md), [Notes recovery](./notes.md),
[Android storage and sync](./android-providers.md) and the
[standalone simulator workflow](./mobile-lab.md). See the
[Apple simulator](./measure-ios-start.md) and [Android emulator](./measure-android-start.md)
startup measurements for repeat runs. Use the [mobile draft checks](./mobile-drafts.md)
to verify text entry, action state and unchanged storage after closing an unsaved edit.

For the React product, [measure the 1,000-task list](./measure-web-list.md)
and repeat the service worker rollback after changing the editor.

Use the [unsigned Mac build comparison](./mac-release.md),
[Todos and Notes iOS archive rehearsal](./ios-archive.md) and
[Android release comparison](./android-compare.md) to verify packaged
pilots separately from host automation tests.

## How Todos works today

Use the [Exact 3 reference implementations](./defaults.md#source-and-storage).
The Mac watcher uses the [in-memory view](../../../../apps/todos-native/exact3/app.contract)
and its [snapshot adapter](../../../../apps/todos-native/exact3/app.ts). Standalone Mac
builds use [Connected Todos](./connected-todos.md). Use the
[product generator](./generator.md) to start another client.
