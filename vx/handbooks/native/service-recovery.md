# Rehearse a Go service rollback

[Release plan](./rollout.md#10-release-and-roll-back-the-first-cohort) · [Connected CRM](./connected-crm.md) · [Compatibility](./compatibility.md)

Use the [recovery check](../../tools/release/api-recovery.mjs) before changing the service behind installed clients. This local exercise uses disposable accounts, loopback HTTP and one SQLite directory across four process starts. The test creates a temporary policy and an offline queue. It never reads the running service's database or grants.

## Retrieve both service versions

The [RC.6 record](./rc6-baseline.json) pins the [previous service](https://github.com/vezham-labs/27-vx-be/commit/1e56b85d403a5f10437a96b32b913e7638c58782) and the [candidate](https://github.com/vezham-labs/27-vx-be/commit/04cbfb05757d260c892ac1ef60b1bca890477483). Both are in the history of `codex/feat-todos-workspaces`. From the frontend root, run the following once if the sibling checkout is missing. Keep the full history. Always build the pinned commits, even if the branch advances.

```sh
git clone --single-branch --branch codex/feat-todos-workspaces --no-tags https://github.com/vezham-labs/27-vx-be.git ../27-vx-be
```

For an existing full checkout with the same origin, run `git -C ../27-vx-be fetch origin refs/heads/codex/feat-todos-workspaces` instead.

## Run from the frontend checkout

Use Node 24, pnpm 12.14.0, Git, Go 1.25.14, a working C compiler and an already populated Go module cache. Both reviewed commits must be present in the local `27-vx-be` clone. The target builds offline with CGO enabled. Use a fresh private output path whose parent exists.

```sh
umask 077
export VX_API_REPO="$(cd ../27-vx-be && pwd -P)"
export VX_API_PREVIOUS=1e56b85d403a5f10437a96b32b913e7638c58782
export VX_API_CURRENT=04cbfb05757d260c892ac1ef60b1bca890477483
export VX_API_OUTPUT="$(mktemp -d)/workspace-review"
git -C "$VX_API_REPO" merge-base --is-ancestor "$VX_API_PREVIOUS" "$VX_API_CURRENT" &&
  pnpm nx run @vx:verify:api-recovery --skipNxCache &&
  shasum -a 256 "$VX_API_OUTPUT"/{previous,candidate,repeat,passed.json}
```

The [builder](../../tools/release/api-build.mjs) uses detached local clones, separate Go build caches and `go mod verify`. It checks embedded revision, dirty flag, dependency checksums, toolchain, platform, CGO and path trimming. Both candidate executables must be byte-identical. All three builds must match the reviewed Todos contract. Both candidate builds must also match the [CRM contract](./connected-crm.md#shared-crm-contract). The previous service predates CRM, so its report records `crmSchema` as `null`.

## Recovery sequence

| Phase            | Check                                                                                                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Previous version | Create one task in North. South stays empty through all four starts.                                                                                                                                                  |
| Upgrade          | Replay the previous write, update the task and save a CRM note. Simulate a lost acknowledgement by retaining the queued operation. A second workspace without CRM permission must return 403.                         |
| Rollback         | Verify that the previous service rejects the newer grant format with 503. Restore its compatible policy, replay the task update and make a third edit. CRM returns 404 and the client preserves the queued operation. |
| Restore          | Use the second candidate build. Read the stored note **before** replaying the operation, then replay and reopen the note. Verify one CRM revision and exactly three task changes.                                     |

Keep the compatible policy with each service version. For this pair, pause CRM writes before rollback, keep the database and queued edits intact, and restore the previous service with a policy that omits `crm_workspaces`. Restore the current service and its grants together. Verify the stored note and workspace access before resuming CRM writes. Keep a tested backup and review any destructive schema change separately.

## Recover a signed-in CRM draft

Run the [browser rehearsal](../../../apps/crm-e2e/service-rollback.mjs)
with Chromium installed. Keep `VX_API_OUTPUT` set to the trusted private
directory from the previous step. Both the browser and Mac tests use the same
[executable checks](../../tools/release/recovery-binaries.mjs). They verify the
completed upgrade and restore, compare the Todos and CRM schemas with
the frontend copies and check each executable's hash again before launch. Use
only artifacts you built or independently reviewed.

```sh
export TODO_API_BIN="${VX_API_OUTPUT:?}/candidate"
NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 \
  pnpm nx run-many -p crm-e2e -t test-connected test-service-rollback --parallel=1 --skipNxCache
```

The second test keeps one browser profile and one temporary workspace
database through five service starts. It uses a local OpenID Connect
issuer and the two real Go revisions. Each restart requires a fresh login.

1. Alice saves an offline note in North. The test reads its operation ID from IndexedDB.
2. Switch to the older service with its compatible grants. Bob signs in. The missing CRM route returns 404. The page hides the draft and editor.
3. Restore the candidate. Bob can open the contact but cannot see or submit Alice's draft. Alice signs back in and syncs it. A test proxy replaces the success response with a 503 after Go commits the note.
4. Switch back to the older service while the receipt is missing. Alice cannot open the editor. The queued request and SQLite receipt survive.
5. Start the second candidate executable. Alice retries the identical request. After a reload, IndexedDB has no pending edit. SQLite contains one note at revision 1 and one receipt for the original operation.

The rehearsal passed at `f16bdd70` with Go `1e56b85` and `04cbfb0` on
31 December 2026. The CRM files matched the [three-product web comparison](./web-release.md#three-product-web-comparison).
This exercise kept the React client fixed. A signed client downgrade,
a deployed tenant and a production database restore still need verification.

## Recover a draft in the Mac app

On an Apple silicon Mac, use the same `VX_API_OUTPUT` and the pinned
Exact 3 checkout. The [Mac rehearsal](../../../apps/crm-e2e/mac-service-rollback.mjs)
builds the CRM lab app and opens it 11 times against five Go service starts.
The ordinary [Mac test](../../../apps/crm-native/lab/mac.mjs) uses separate,
short-lived lab grants.

```sh
export EXACT3="$(cd ../exact3 && pwd -P)"
export EXACT_TS_TOOLS_DIR="$EXACT3/target/ts-tools"
export VX_CRM_OUTPUT="$(mktemp -d)"
export TODO_API_BIN="${VX_API_OUTPUT:?}/candidate"
pnpm nx run crm-native:test-connected-mac --skipNxCache &&
pnpm nx run crm-e2e:test-service-rollback-mac --skipNxCache
```

The launcher completes PKCE against the local issuer using synthetic
accounts. It creates an owner-only session file for each launch and
removes it afterward. The [Swift host](../../../apps/crm-native/exact3/connected/modules/crm-store/apple/CrmStore.swift)
checks the Go profile before each read or write in this mode. The token
stays outside the shared TypeScript logic and the saved draft.

- The older service returns 403 at the native profile check. The browser
  sees 404 at the missing CRM route. Both clients keep Alice's draft private.
- A valid token for Bob cannot open Alice's queue, even if Go returns a
  successful profile response. Read-only access hides the draft. Removing
  membership returns 403 and revoking Alice's token returns 401.
- Go saves one edit before the proxy returns 503. A second downgrade leaves
  the local queue unchanged. After recovery the app replays the same bytes,
  clears the queue and reopens revision 1. SQLite contains one receipt.

This run exercises the Mac lab app with a temporary session.
Platform browser callbacks, Keychain storage and a deployed issuer still
need separate verification.

## Local evidence on 31 December 2026

The first run used Go `bfcccf6` for the candidate. Its results identify the service used in the earlier browser and Mac measurements. That revision predates the CRM schema check.

The service ran on one arm64 Mac. The verifier writes `passed.json` only after the final checks. Preserve that file with all three binaries in private storage. The report contains build metadata and outcomes. Test grants and database files are disposable.

| Artifact             | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| Previous             | `3e2280b5dfcd80eb93307078019de455117cf75f235b3c83391af77378b2e194` |
| Candidate and repeat | `5090735bc2ed7a04552e8b7bd92a191e726ed5693f60e1a3b96e705b9269b6c2` |
| Recovery report      | `f473e5ba4216c5750057a279e9e09bd5395799c244d50c0fd9e50e0868c6c966` |

A second run used Go `04cbfb0` and the same previous service. Both clean builds matched both reviewed schemas. The upgrade also verified that the client trims the Unicode next-line character from the queued text. After rollback and restore the note survived with one revision.

| Artifact                          | SHA-256                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| Candidate and repeat at `04cbfb0` | `6605f23a4d2cfcd266b155d629db091c3e7b66dff52f6486d4cb4fa7c8b9f28a` |
| Recovery report at `04cbfb0`      | `c19d1c77a79ea41e1bb19231dd3636d459c7c305afbc35f7b493afc2653af385` |

The Todos workspace contract and generated client matched. Eight service scenarios passed, including revocation, role downgrade, workspace switching and retry after a lost response. The [connected CRM tests](./connected-crm.md) additionally exercised a local OpenID Connect issuer. The service-only exercise uses local bearer grants. The browser and Mac recovery tests use the local issuer. Production identity, independent build machines, representative data recovery and rollout approval remain open.
