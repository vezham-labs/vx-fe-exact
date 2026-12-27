# Exact 3 migration

## Decision on 28 December 2026

Keep the existing Exact 2 checkout and launchers on hold at
`539a36b928b688ac3ec1ad776ac3521ba900d3c0`. This is the tested baseline,
95 commits before the local `exact2-final` tag. Do not update the sibling
`exact` directory in place. Exact 3 has separate history. Use a sibling
`exact3` checkout and an isolated pilot under the existing Todos Nx project.
The React app remains the web product. The Exact web build exercises the
same Contract and TypeScript sources as the Mac port.

## Compatibility audit

| Boundary          | Current dependency                                                             | Migration check                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product rules     | React and Contract consume `@vx/todos`                                         | Reuse the existing reducer without copying the rules into the view. Check the web product and the new hosts independently.                                                        |
| App sources       | Exact 2 invokes an `answer` dispatcher                                         | Export named functions for the Exact 3 runtime. Test with the native compiler and exercise successive operations, including rename and reopen.                                    |
| Contract          | The current view uses shapes, queued mutations and platform-dependent controls | Run the migration checklist, host-specific checks and the actual view on web and Mac. Retain keyboard entry, counts, editing, grouping and deletion.                              |
| Installed storage | Connected Todos, Reminders and standalone Notes use `storage.sqlite`           | Keep existing stores intact. Test export and import on disposable copies, including unacknowledged operations and blocked edits. Require a working restore path before switching. |
| Identity          | The lab adapter uses scoped Go requests and temporary credentials              | Prove the new request and credential interfaces on every host. Check expiry, cross-account reads, revoked membership and offline replay.                                          |
| Native Go         | The compiler and reader expect `app.plan` and `app.hbc`                        | Version the preview protocol and qualify a new host separately. Keep the current kits and update channel isolated.                                                                |
| Builds            | Our launchers use Exact 2 scripts. Release checks hash those payloads.         | Pin the compiler, replace packaging assumptions and run clean builds on independent runners before changing the default.                                                          |
| App generator     | Vx Native CLI emits the existing template                                      | Keep the generator unchanged until the pilot works. Then generate a second product from the new template and run its tests.                                                       |

The [upstream migration guide](https://exact.expo.dev/docs/migrate)
describes the separate histories, manual steps and installed-data limitations.
The [TypeScript guide](https://exact.expo.dev/docs/learn/typescript) explains
the named exports and the differences between browser and native execution.

## Order of work

1. Port the in-memory Todos experience. Keep the original app and its bundle ID available for comparison.
2. Verify connected Todos using a disposable database and the local Go API. Include rollback with an unsent edit. See [the existing sync checks](../connected-todos.md).
3. Qualify Native Go pairing and live reload, then Notes storage and Reminders collaboration. Verify the hosted iPhone, iPad, Duo and Android builds on the mini.
4. Update the generator and release checks. Retire Exact 2 only after the [release checks](../rollout.md#10-release-and-roll-back-the-first-cohort) and a recovery rehearsal pass.
