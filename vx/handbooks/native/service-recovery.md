# Rehearse a Go service rollback

[Release plan](./rollout.md#10-release-and-roll-back-the-first-cohort) · [Connected CRM](./connected-crm.md) · [Compatibility](./compatibility.md)

Use the [recovery check](../../tools/release/api-recovery.mjs) before changing the service behind installed clients. This local exercise uses disposable accounts, loopback HTTP and one SQLite directory across four process starts. The test creates a temporary policy and an offline queue. It never reads the running service's database or grants.

## Run from the frontend checkout

Use Node 24, pnpm 12.14.0, Git, Go 1.25.14, a working C compiler and an already populated Go module cache. Both reviewed commits must be present in the local `27-vx-be` clone. The target builds offline with CGO enabled. Use a fresh private output path whose parent exists.

```sh
umask 077
export VX_API_REPO="$(cd ../27-vx-be && pwd -P)"
export VX_API_PREVIOUS=1e56b85d403a5f10437a96b32b913e7638c58782
export VX_API_CURRENT=04cbfb05757d260c892ac1ef60b1bca890477483
export VX_API_OUTPUT="$(mktemp -d)/workspace-review"
pnpm nx run @vx:verify:api-recovery --skipNxCache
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

The Todos workspace contract and generated client matched. Eight service scenarios passed, including revocation, role downgrade, workspace switching and retry after a lost response. The [connected CRM tests](./connected-crm.md) additionally exercised a local OpenID Connect issuer. The rollback exercise uses local bearer grants. Production identity, independent build machines, representative data recovery and rollout approval remain open.
