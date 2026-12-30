# Working with Exact 3

Use [the pinned compiler setup](./migration.md#run-the-local-pilot) once per development Mac.
Set `EXACT3` if the checkout is outside `../exact3`. The compiler checks the
revision before staging source. A missing or mismatched compiler stops the
command. Only the explicit rollback commands use `EXACT` and the Exact 2 SDK.

## Daily commands

Run from the frontend workspace. The React sites keep their local CSS and
use `@vezham/react`. Each native project uses Contract and the same product's
TypeScript rules. Exact 3 web tests exercise the Contract in a browser separately
from React and Playwright.

```sh
pnpm nx run native-go:inventory
pnpm nx run todos-native:dev --output-style=stream
pnpm nx run reminders-native:check-native
pnpm nx run notes-native:test-web
pnpm nx run todos-native:test-mac
pnpm nx run todos-native:test-connected-mac
pnpm nx run native-go:test-launchers
```

| Command                                                | What runs                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `<product>-native:dev`                                 | Native Go opens the product on macOS. Type a registered name to switch, `retry` to rebuild or `quit` to stop. |
| `native-go:dev`                                        | Start the Mac host with Todos. Set `VX_NATIVE_PROJECT=notes` to start with Notes.                             |
| `<product>-native:mac`                                 | Build and open a standalone Mac app. Use `build-mac` to build only.                                           |
| `<product>-native:check-native`                        | Check the Mac source and manifest with the pinned compiler.                                                   |
| `<product>-native:test-web` and `test-mac`             | Run the reference product's tests. The Mac target exercises AppKit.                                           |
| `<product>-native:check-ios` and `check-android`       | Run compiler and engine checks locally. Record simulator and emulator results separately.                     |
| `native-go:preview:iphone`, `ipad`, `duo` or `android` | Serve the fixed Todos and Notes lab sequence with a matching kit receipt, trusted lab endpoint and client.    |

`./exact.mjs --help` in any of the four reference projects lists supported local
commands. `./exact.mjs mac` builds, `./exact.mjs mac --run` opens, and
`./exact.mjs dev` starts the watcher. The editor tasks use the same entry point.

## Source and storage

| Project   | Source                                                                                                                                            | Behavior                                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Todos     | [Local view](../../../../apps/todos-native/exact3/app.contract) and [connected view](../../../../apps/todos-native/exact3/connected/app.contract) | Preview and basic tests start with a fresh list. The standalone Mac app uses Connected Todos and its separate SQLite store. Use the [local Go workspace](./connected-todos.md) for sync and recovery.     |
| Notes     | [Notebook](../../../../apps/notes-native/exact3/app.contract)                                                                                     | The standalone client uses [its own database](./notes.md). Live previews keep changes in memory.                                                                                                          |
| Reminders | [View](../../../../apps/reminders-native/exact3/app.contract) and [adapter](../../../../apps/reminders-native/exact3/app.ts)                      | The offline view supports search, editing, notes, dates, daily repeats, completion, reopening and deletion. It passes a snapshot to each operation. The older sharing lab and its database stay isolated. |
| Native Go | [Mac catalog](../../../../apps-internals/native-go/tools/exact3/projects.mjs)                                                                     | Todos and Notes are built in. Reminders uses the same registration path as a generated product.                                                                                                           |

For a new product, follow [Vx Native CLI](./generator.md) using CLI commit
`696a090` or a compatible later build. The `app` and `register` generators
both select Exact 3 with no version flag. Registration is a separate action
for trusted offline Mac projects. Adding a name to the Mac list does not
install a mobile client.

## Shared controls

`@vx/native` exports [the Exact 3 controls](../../../../packages/vx/native/exact3/index.contract).
Todos and Notes stage `ui.contract` with the native fallback and a browser
style variant for the web host. Run `pnpm nx run @vx/native:test-catalog`
and [follow the platform checks](../controls.md) for shared changes.
Run `pnpm nx run @vx/native:test-web` and
`pnpm nx run @vx/native:test-mac` to exercise those controls inside Notes.
Use `pnpm nx run reminders-native:test-live-mac` to confirm that a view edit
changes the plan, a rules edit changes the bytecode and returning from Todos
and Notes restores an empty Reminders preview.

Older Contract files use `@vx/native/exact2`. The rollback worker maps the
original unversioned import to the same older controls for archived projects.

## Mobile builds

Review and publish the frontend commit to `timeline` first. From a clean
checkout use `native-go:build-ios-ci` or `native-go:build-android-ci` for a
simulator or emulator kit. The same commands on Todos and Notes select the
standalone [mobile lab](./mobile-lab.md). Dispatch checks the remote commit
before submitting a manual build. A dispatch alone never counts as a pass.

Follow the [iPhone, iPad and Duo](./native-go-ios.md) or [Android](./native-go-android.md)
procedure to match the kit, supply private pairing settings and run the paired
observer. The two mobile readers currently accept the verified Todos and Notes
sequence. Arbitrary generated projects remain Mac previews. Production identity,
signing, physical devices and distribution require separate qualification.

## Explicit rollback

For the original apps, `exact2.mjs`, the root `app.contract` and the
`exact2-` Nx targets preserve the old host. For example, use
`pnpm nx run todos-native:exact2-test-mac` or
`pnpm nx run native-go:exact2-preview:duo`. Use `--no-exact3` on both
generators only when exercising the old catalog. Legacy lab instructions
refer to these targets. Use the pinned older checkout for a complete historical
replay. Never aim a rollback at a current user database or mix kit versions.
