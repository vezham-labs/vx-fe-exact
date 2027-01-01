# Working with Exact 3

Use [the pinned compiler setup](./migration.md#run-the-local-pilot) once per development Mac.
Set `EXACT3` if the checkout is outside `../exact3`. The compiler checks the
revision before staging source. A missing or mismatched compiler stops the
command. Use only the Exact 3 engine.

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

## Mobile builds

Use a clean checkout whose commit matches the published `timeline` revision. The launchers check that revision against GitHub first. Keep the Apple and Android receipts tied to that same commit.

- For Apple, `pnpm nx run native-go:build-ios-ci` prints the [manual Xcode Cloud settings](./native-go-ios.md#xcode-cloud-upgrade-kit). The Todos and Notes targets select the [standalone recovery workflow](../native-recovery.md#build-and-collect). The command exits with status 1 because a manual start is still required. In ConnectedTodos select the printed workflow and branch, set the listed variables, remove the variables under `unset` and start the two actions. No GitHub Mac job is submitted.
- For Android, `pnpm nx run native-go:build-android-ci` submits the [emulator job](./native-go-android.md) to GitHub Actions. The corresponding Todos and Notes targets submit the [standalone mobile job](./mobile-lab.md). Check the actual result before using a kit.

[Verify the paired receipts](./native-go.md#verify-another-project-on-mobile) before installing. The mobile check switches between Notes, Todos and one registered project. The [v1.1 lab run](../upgrades.md#live-previews-on-the-lab-mac) verified the registered CRM heading. Product interactions, production identity, signing, physical devices and distribution require separate evidence.

## Recovery

Follow the [release recovery policy](../stable.md#branch-and-recovery-policy). Use isolated copies and verified artifacts. Test the schema converter with `pnpm nx run todos-native:test-exact3-migration`.
