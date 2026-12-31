# Connected browser services

The versioned product APIs and their generated TypeScript types stay in `@vx/todos` and `@vx/crm`. Both browser adapters use [the same session boundary](../../../packages/vx/web-shell/src/session.ts) and [IndexedDB transaction helper](../../../packages/vx/web-shell/src/records.ts). Native builds keep their reviewed standalone providers. Native Go has no access to these sessions.

## Add a consumer

1. Open a new `accountSession` for each account and workspace. Pass the controller signal for that screen and an error factory understood by the product. Abort on navigation, account replacement or logout. Never persist the login generation.
2. Verify the active grant with an authenticated read before opening private storage. Validate the server role before exposing a queue. Use the generated client to check response identity, workspace and schema. The service validates the session generation, expiry, cache policy and role. Server membership remains authoritative.
3. Namespace the database by product and the record by account, workspace and, when applicable, resource. Decode existing bytes and validate new ones within one transaction. A missing record can start empty. Abort on corrupt data. Notify other tabs only after completion. A successful compare-and-swap can leave the bytes unchanged.
4. Keep sync policy in the product. [Todos](../../../apps/todos/src/pages/connected/account-session.ts) validates the change feed before replay and advances the cursor on pull. [CRM](../../../apps/crm/src/pages/connected/session.ts) retains the pending operation until the server confirms its revision. A reader cannot load the previous editor's draft. Preserve operation IDs across retries.
5. Keep authentication changes independent of an obsolete editor's signal. Verify the new session before showing signed-in state. Repeat membership checks on return from offline operation and cancel obsolete work before rendering.

## Verification

Run from a clean install with the [local Go fixtures](./service-recovery.md). The service rehearsal builds the reviewed previous service and two candidate copies. Use its `VX_API_OUTPUT` and `TODO_API_BIN` for browser checks.

```sh
pnpm nx run-many -p @vx/web-shell @vx/crm @vx/todos crm todos -t typecheck test --parallel=2 --skipNxCache
NODE_ENV=production V_IS_DEBUG=false pnpm nx run-many -p todos-e2e -t test-account test-workspaces test-oidc test-oidc-logout --parallel=1 --skipNxCache
NODE_ENV=production V_IS_DEBUG=false pnpm nx run-many -p crm-e2e -t test-connected test-service-rollback --parallel=1 --skipNxCache
pnpm nx run todos-native:test-exact3-migration --skipNxCache
```

These are local issuer tests. Do not infer tenant approval, multi-instance session replication or production data recovery. Use [the service recovery procedure](./service-recovery.md) for the Mac and private browser rollback.
