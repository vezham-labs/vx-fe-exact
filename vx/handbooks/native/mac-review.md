# Review a Mac app beside React in Ark

From the workspace root, choose one registered product key or `playground`.

```sh
pnpm nx run @vx/native-kit:review-mac --product=playground --output-style=stream
```

Leave Nx running during the review. It prints the path to the verified Mac app and a local React URL. Ctrl+C stops the React site. The Mac app remains available. Edit code and rerun to take a new snapshot.

| Key          | Mac app                                             | React project in Ark                     |
| ------------ | --------------------------------------------------- | ---------------------------------------- |
| `playground` | Native Playground                                   | `react-playground`                       |
| `todos`      | Connected Todos with a disposable offline workspace | `todos`                                  |
| `notes`      | Notes with SQLite                                   | `notes`                                  |
| `crm`        | Registered offline CRM with draft storage           | `crm`                                    |
| `reminders`  | Reminders                                           | Native only until a React sibling exists |

The target uses the existing [registry](../../tools/native-kit/registry.mjs). For a new product, register its native project and create the sibling React app through `@vx-cli/react`. Preserve the category and subdirectory. For example, `apps/<key>-native` pairs with `apps/<key>` using Nx project `<key>`. Use the existing Vezham React packages and app-local CSS. Native-only products open just the Mac app. Playground is the paired fixture. A new native adapter needs explicit macOS staging and a Contract suite.

## Other modes

```sh
pnpm nx run @vx/native-kit:review-mac --product=notes --plan
pnpm nx run @vx/native-kit:review-mac --product=crm --verify-only --output-style=stream
pnpm nx run @vx/native-kit:test-review-mac
```

- `--plan` resolves the pair and lists the staged files, SDK revision and input digest locally. It never contacts Rex.
- `--verify-only` runs the remote build and verifies the return without starting React or opening windows.
- `test-review-mac` exercises the registry, fixture, local site, LAN selection, archive validation and mismatched returns. It does not need a mini.

### Compare Notes and Todos

```sh
pnpm nx run @vx/native-kit:review-mac --product=notes --output-style=stream
pnpm nx run @vx/native-kit:review-mac --product=todos --output-style=stream
```

Run one build at a time on the mini. To keep both pairs available, leave the first Nx process running and start the second in another terminal after the first pair is verified.

### Automatic window placement

Keep the laptop open with its built-in display active. On the review Mac, the terminal or IDE running Nx needs access under **System Settings → Privacy & Security → Accessibility**. The helper runs with the local Swift command line tools. It uses Ark’s English **File → New Window** menu when Ark already has a window.

For a paired review, Nx opens React in a separate Ark window on the left and the returned AppKit app on the right. It computes the two halves from the built-in display’s usable frame, accounting for the menu bar and Dock even when another monitor is primary. The local React server keeps responding during placement. Native-only launches, `--plan` and `--verify-only` bypass the tiler.

Wait for **Verified built-in display**. This line includes the display ID, both sets of bounds in points (`x, y, width, height`) and the native process ID. The helper matches the selected loopback URL and the exact returned bundle path. It checks for page content and reads both frames repeatedly to catch delayed resizing. If a newly opened review stays blank, it can refresh once while that same URL is still selected in Ark’s main window. It stops managing the windows after verification.

To check an open pair or restore its layout without another build, use the full app path and URL printed by the same Nx run. Keep that tab selected in exactly one Ark window. Set `APP` and `URL` to those two values in a second terminal.

```sh
swift vx/tools/native-kit/mac-review/tile.swift "$APP" "$URL" --inspect
swift vx/tools/native-kit/mac-review/tile.swift "$APP" "$URL" --retile
```

`--inspect` only reads the layout. `--retile` raises and repositions the existing pair. Neither opens a new tab or starts a new server.

Notes uses its local notebook. Cancel the test draft to leave existing notes untouched. For Todos, the launcher creates a fresh SQLite store under the verified review folder and supplies the fixture identity with the sync port disabled. Reopening the bare app from Finder skips that setup. Run the target for a fresh workspace. The React root keeps its own list. Native edits remain queued in the disposable store, including deletes. This comparison covers local interactions only.

## Workstation and lab setup

Use a trusted private network where the mini can reach this Mac. On the review Mac, use the normal workspace dependencies, Node 24, Python 3.9 or later, macOS command line tools, Ark and Rex. Keep the remote session connected and allow the invoking terminal to automate Rex if your team permits it.

| Optional variable        | Default                                                   | Use                                                                             |
| ------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `VX_REX_HOST`            | `vezham-lab-mini`                                         | Exact name of the remote host in Rex                                            |
| `VX_REX_SESSION`         | `wandering-cove`                                          | Existing session on that host. Each build adds a fresh tab                      |
| `VX_MAC_REVIEW_HOSTNAME` | `lab-vezham`                                              | Mini’s macOS LocalHostName. The shell checks this before fetching inputs        |
| `VX_MAC_REVIEW_ADDRESS`  | Private IPv4 address of en0 or the sole private interface | This Mac’s reachable LAN address when Wi-Fi, Ethernet or VPN interfaces overlap |

The Apple silicon mini uses Xcode, Node 24 and its existing private Vezham Rust installation under `~/.local/share/vezham/toolchains/exact3-*`. The worker expects one installation with Rust 1.100.1, esbuild 0.28.2 and TypeScript 7.0.2. The first build for an SDK pin fetches that Exact revision, the Rust Wasm target and locked Cargo dependencies. Keep `~/.local/share/vezham/mac-review/<revision>` for subsequent builds. One review holds the shared `mac-review/active` lock at a time. After a reboot, verify that no review worker is running and the lock predates startup. Only then remove the empty lock directory with `rmdir`. Leave an active or ambiguous lock alone.

## What moves between Macs

1. This Mac stages the current working files through the product adapter. Review only trusted source. The job includes native sources, shared logic, tests and the build worker. The React project and Git checkout stay here.
2. Rex opens a new remote tab. A one-use download on a private interface expires after five minutes. The mini checks the HTTPS public key and job checksum, then runs strict checks, every named macOS Contract case and an AppKit development build. The return path is private to the job and restricted to the same peer. The build window is 45 minutes. On expiry the review server closes active transfers. Start a fresh review to retry.
3. This Mac checks the receipt and ZIP hash. It passes the verified bytes directly to an isolated extractor in a new, empty folder. The extractor checks all entries before writing any files. The review then verifies the executable hash, bundle ID, arm64 architecture and code signature. Find each successful app and `verified.json` in `~/Library/Application Support/Vezham/Mac Reviews/<key>/`. Old builds stay separate. Remove obsolete review folders once the apps are closed. The native bundle ID stays the same across reviews, so use test data.
4. Nx builds the React project locally. The server holds a fixed snapshot on `127.0.0.1` and opens the React root in Ark. The snapshot excludes hidden paths, source maps and symlinks. It needs a regular `_shell.html` file and unique routes. The native window runs the returned app. React opens at `/` for each pair. The target does not start a Go service or connect sessions between clients. These are development builds. Signing for distribution, uploads to CI and release acceptance are separate.

## Troubleshooting

- If Rex automation is unavailable, use `--manual --output-style=stream`. Read the one-line command from the private file printed by Nx and run it only in the trusted mini’s Rex tab before expiry. Keep it out of chat and logs.
- If the mini never connects, check the host, session, local hostname and LAN address. Inspect the new tab for compiler errors. Keep both Macs on the same network through the return transfer. The local transfer stops when its address disappears. Wait for the mini job to exit and rerun on a shared network.
- **Automatic placement unavailable** means the layout was not verified. Check the displayed reason, the built-in display, Accessibility access and the exact URL in Ark. Dismiss open menus, select the review tab and retry with `--retile`. The helper skips ambiguous matches and never chooses an external monitor as a fallback. If a window’s minimum width exceeds half the usable screen, macOS may prevent the split. The served site remains available at the printed URL.

## Verification on 2 January 2027

| Product    | macOS review                                                                                               | React review                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Playground | Returned from the mini. Three cases passed. Verified the new process beside Ark with an earlier copy open. | Matched the form in Ark and passed the existing browser comparison at both widths.                            |
| CRM        | Returned from the mini. Four cases passed.                                                                 | Built locally and fetched the page and its linked assets.                                                     |
| Reminders  | Returned from the mini. Two cases passed.                                                                  | No React sibling.                                                                                             |
| Notes      | Returned from the mini. Strict check, draft-resize Contract case and bundle verification passed.           | Verified blank-title validation, Save enablement and cancellation beside AppKit. Both libraries stayed empty. |
| Todos      | Returned from the mini. Strict check, row-version Contract case and bundle verification passed.            | Verified add, complete, reopen and delete beside AppKit. Both displayed 0 → 1 → 0 → 1 → 0 remaining.          |

The first interaction checks used manual window placement. Four Todos operations remained queued in the disposable workspace after removing the sample task. No live sign-in or backend sync was exercised.

For the automatic placement check, we ran both `review-mac` commands through Rex. The Notes input digest began with `b7acce0f60be` and the Todos digest with `1ae101fdc145`. Each return passed the bundle and signature checks. We fetched the React pages and all five linked Notes assets and six linked Todos assets.

After a separate retry lost the Rex session, we used those same returned apps and running Nx sites for the final Ark launch checks. Both pairs passed together on a built-in display 1,440 points wide. Ark started at x = 0 and AppKit at x = 720. Both windows were 720 points wide and started at y = 30, with no overlap. We confirmed the Notes search field and Todos input in Ark, then rechecked the original pairs with `--inspect` after closing the duplicate test windows.

The thirteen local review tests cover the five input sets, snapshot boundaries, database isolation, failure handling and, on macOS, simulated monitor offsets, odd widths, safe areas, overlap and URL validation. The layout test does not open windows. Run a live review to verify placement on a workstation.
