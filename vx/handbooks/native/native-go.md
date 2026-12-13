# Vezham Native Go

[Native Go](./README.md#names-and-identifiers) is the planned internal client for
trusted team projects. Install one compatible build per platform and runtime
version. A new product can use that installation when its required native
capabilities are already present.

**Engineering constraint.** [Exact's development loader](https://exact.expo.dev/docs/reference/developer/open-the-same-development-url-on-apple-hosts)
supports live updates. On Apple it expects a matching native build receipt for
the host and target. The built-in launch scheme is app-specific. A QR code alone
cannot make an ordinary Todos binary load another project. Prototype a common
host and verify which inputs bind a plan to an app before promising reuse.
Keep the receipt checks intact. If a project requires a different native binary,
offer a centrally built development app for that project.

Keep the client, runtime checks and server independently testable. If extracted,
the proposed package names are `@vezham/dev-client` for development features
in a dedicated app, `@vezham/dev-runtime` for session and compatibility logic
and `@vezham/dev-server` for remote previews. Keep these separate from
`@vezham/native-go`, the package used by the internal client.

## Nx preview target

**Proposed.** Vx Native CLI will add a `dev` target to each native Nx project.
Run `pnpm nx run <product>-native:dev` at the workspace root. Each target
starts or reconnects to its own remote workspace and prints a pairing QR code.
For example, a team with Todos and CRM would run these in separate terminals.

```sh
pnpm nx run todos-native:dev
pnpm nx run crm-native:dev
```

CRM is illustrative. The current [Todos commands](./README.md#project-layout-and-nx-commands)
include `pnpm nx run todos:dev` for the website. The native project has no
`dev` target yet.

Register the target through `@vx-cli/native` and reuse `@vx-cli/dev` for
pairing, reconnection and logs. Read the project root from Nx so a folder
move does not break the session. Keep the live target uncached. Stopping the
target closes the connection and invalidates outstanding pairing codes.
Keep compilation and signing on the [central workers](./mobile-builds.md).

## From a saved edit to a device

1. **Select.** Nx selects the native project. The target resolves the developer,
   manifest, shared sources and SDK requirements. Send the selected revision
   and incremental edits to a private remote workspace. For Todos, include
   changes to `@vx/todos-core`. Exclude secrets, build outputs and unrelated apps.
2. **Pair.** The server returns a short-lived, single-use pairing code. Scan it
   in Native Go, sign in, check the project and environment, and confirm. Validate
   project access on the server. Treat the QR code and deep link as invitations.
   Keep credentials and signing keys out of both. See the
   [device authorization guidance](https://www.rfc-editor.org/rfc/rfc8628.html#section-3.3.1).
3. **Check compatibility.** Match the installed client's platform, runtime version,
   Exact revision, build receipt and supported capabilities to the requested
   preview. Reject an unknown or incompatible build and show the missing capability
   and a link to the appropriate internal build. Never load arbitrary URLs.
4. **Preview.** The remote worker compiles Contract, bundles supported TypeScript
   and serves the plan and assets over authenticated HTTPS. Apply compatible
   saves in place. Keep the last working preview on a compile error and show the
   error in DevTools. A reconnect fetches the latest compatible revision.
5. **Switch.** End the previous session, cancel requests and subscriptions, and
   dispose of its runtime before opening the next project. Scope tokens, files,
   caches and logs to project, environment and user. Recheck access when opening
   recent projects. Sign-out clears local credentials and revokes active sessions.

Exercise push notifications, universal links, app groups, payments and other
identity-bound behavior in the product's own signed build. A shared preview
cannot verify those integrations.
