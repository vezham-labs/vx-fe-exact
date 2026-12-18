# Vezham Notes

Notes is the v0.8 reference for starting a paired product. The web client
uses React and local CSS. The native client uses Exact Contract and the
shared Vezham controls. Both pass edits to the same TypeScript rules.

| Owner        | Location                                                | Responsibility                                                                 |
| ------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Web          | `apps/notes`                                            | Browser editor, Markdown preview, IndexedDB and tab refresh                    |
| Native       | `apps/notes-native`                                     | Contract editor, Markdown preview, SQLite and the disposable preview adapter   |
| Product      | `packages/vx/products/notes`                            | Private `@vx/notes` rules for edits, versions, folders, search, pins and Trash |
| UI           | `packages/vx/react`, `packages/vx/native`               | Local icon action and Contract controls                                        |
| Verification | `apps/notes-e2e`, `apps/notes-native/app.test.contract` | Browser scenarios and native behavior                                          |

## Start the next product

Use Node 24, the pinned pnpm, Bun and Exact versions and the
[linked Vx Native CLI](./internal-preview.md#connect-the-unpublished-cli).
The paired generator lives in `vx-fe-cli`. Use a checkout containing
`a883d74` until a reviewed package version is available. This includes the
paired generator and isolates type declarations from public web assets.
The generated clients run without a globally installed CLI.

From the frontend workspace, choose a new project key. Run a dry run first.

```sh
pnpm nx g @vx-cli/native:app journal --withWeb --displayName="Vezham Journal" --no-interactive --dry-run
pnpm nx g @vx-cli/native:app journal --withWeb --displayName="Vezham Journal" --no-interactive
pnpm install
pnpm nx run @vx/journal:test
pnpm nx run journal-native:check-native
```

The CLI delegates the React and Playwright templates to `@vx-cli/react` and
calls the pinned `exact new` for native. It wires project references, a private
product package, tests and the Native Go preview targets in one Nx tree.
Omit `--withWeb` when the web app already exists. Existing product rules stay
intact. Choose unused preview ports and replace the sample screens and tests.
For Notes we set the web preview port to 8086 so it can run alongside Todos.

## Verify Notes locally

```sh
pnpm nx run @vx/notes:test
pnpm nx run notes:build
pnpm nx run notes-e2e:e2e -- --project=chromium
pnpm nx run notes-native:check-native
pnpm nx run notes-native:test-mac
pnpm nx run notes-native:test-live-mac
```

The last command needs a prepared Native Go macOS host. It checks a draft
across a Contract reload, a TypeScript update and a return to the original
sources. It also checks narrow and wide layouts around the 620-point split.
The standalone suite runs in Exact's disposable test storage.

## Check the simulator lab

Use the [prepared lab workflow](./internal-preview.md#daily-previews-on-vezham-lab-mini).
Sync the reviewed runner scripts to the lab Mac before testing a new probe.
Keep the existing pinned Native Go kits and dedicated simulator assignments.
Use Rex to confirm the standby process is ready. Run one command at a time
from the developer Mac and save each report separately.

```sh
VX_LAB_VERIFY=1 pnpm nx run notes-native:preview:iphone
VX_LAB_VERIFY=1 pnpm nx run notes-native:preview:ipad
VX_LAB_VERIFY=1 pnpm nx run notes-native:preview:duo
VX_LAB_VERIFY=1 pnpm nx run notes-native:preview:android
```

Expect `0 notes`, `Live 1 note`, `Live 7 notes`, then `0 notes`.
The temporary seven-note offset proves that a shared TypeScript change
reached the running process. Check the draft and Save action after resize,
large text and Duo fold changes where supported. Keep the report with the
kit digest, revision hashes and target. A successful web or Mac check
does not cover the simulator lab.

## Data boundary

Save is explicit. The web client commits to IndexedDB and sends revision
notifications to other same-origin tabs. A stale editor can save a copy.
The standalone app keeps its notebook in its own SQLite database.
`app.preview.ts` supplies session-only data to Native Go with no grants.
Switching projects or reloading the data module discards preview data.
No account, server synchronization or cross-device recovery is included.
Use test notes only until the v0.9 account and workspace checks pass.

## Verification on 19 December 2026

| Check              | Result                                                                                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Paired generator   | Generated Notes from one key. Eight CLI tests and the Native Go generator fixture passed.                                                                                    |
| Browser            | Ten scenarios passed across Chromium, Firefox, WebKit, Mobile Chrome and Mobile Safari. These include offline editing, recovery of a stale tab and the narrow header layout. |
| Standalone macOS   | The SQLite Contract scenario passed 57 steps with 18 assertions, including the row delete action and restore.                                                                |
| Native Go on macOS | Four revisions passed in one session. The draft survived width changes through 900, 390, 619, 620, 880 and 390 points.                                                       |
| Tooling            | All 76 Native Go, native build and audit tests passed.                                                                                                                       |
| Simulator lab      | Pending on iPhone 17 Pro, iPad, Duo and Android. The lab was offline during the local pass.                                                                                  |

The two mobile browser profiles emulate browsers. Record native results
only after running the lab commands above on the dedicated targets.
