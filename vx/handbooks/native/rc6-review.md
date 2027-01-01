# RC.6 framework lock and product review

**Use [`bdc15397`](https://github.com/vezham-labs/vx-fe-exact/commit/bdc1539747afa0fcdaba42c619c811a5503cf5ad) as the internal engineering baseline.** The [lock record](./rc6-baseline.json) fixes the frontend tree, CLI and engine revisions, registry manifests, Go versions, API schemas and report digests. The [approved matrix](./compatibility.md#rc6-review-scope) sets the limits of the [verification](./rc6.md#verified-candidate). The RC.6 freeze admitted no products. The subsequent [v1.0 decision](./qualification.md#internal-approval) covers three products and preserves this historical lock. Performance work stays deferred.

## What the review established

- **Discovery and isolation.** The four manifests produced 16 platform jobs. A disposable registry with the two built-in adapters and 126 generated descriptors produced 512 jobs across four platform plans. Each job matched its Nx target. Every planned preview selected memory with no identity, network or grants. Registration rejected product 129. This exercised the [planner](../../tools/native-kit/product-jobs.mjs) and policy only. The [committed test](../../../apps-internals/native-go/tools/exact3-registry.test.mjs) covers 60 generated products alongside Todos and Notes.
- **Product and host checks.** All 69 host tests and 211 release tests passed. Type checks and 70 tests passed across the web shell, Todos and CRM projects. A local run removed the React Start registration from the generated CRM route tree. The reviewed file was restored. Check generation order and require a clean diff before automating onboarding.
- **Build evidence.** The private archive passed all 23 file checks. Replaying the saved reports reproduced the web and Android comparisons and both Apple verdicts. [Xcode Cloud build 11 matched](./rc6.md#rejected-apple-comparison). Build 10 still failed on two iOS Notes linker sections. Resolve the intermittent difference before signing.
- **Recovery.** Both Go versions passed module verification, vet and compilation. The race detector reported no failures in 25 rollback tests and 28 candidate tests. The connected Todos and workspace clients passed against the rebuilt candidate. A fresh clone of the [backend branch](https://github.com/vezham-labs/27-vx-be/tree/codex/feat-todos-workspaces) supplied both commits for a second offline rehearsal. Baseline, upgrade, rollback and restore reproduced the original report byte for byte on Apple silicon. Replaying the queued write left one CRM revision and three Todos changes.

## First internal review group

These were the review requirements at the freeze. The [v1.0 record](./v1.0-internal.json) identifies the accepted clients and their limits.

| Product | Why review it                                         | Required before admission                                                                                                                                                            |
| ------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Todos   | The only registered adapter with standalone sign-in   | Exercise workspace isolation, revocation, offline replay and rollback with the intended account configuration.                                                                       |
| Notes   | Local SQLite and unsent drafts                        | Restore a draft after a schema upgrade and downgrade on the intended clients. Preserve the failed Apple comparison.                                                                  |
| CRM     | Distinguishes an isolated preview from connected work | Choose the intended identity first. The registered `app.vezham.crm` and the [connected lab](./connected-crm.md) `app.vezham.crm.exact3.lab` have different permissions and evidence. |

Keep Reminders in reserve for an offline review. It has no registered React project and the reviewed Go sign-in routes exclude Reminders. Use [Expenses](./stable.md#acceptance-product) to test onboarding independently before expanding to the next group.

## Before admitting a product

This section records the scope at the RC.6 freeze. Follow [v1.0 qualification](./qualification.md) for the current owners, three-product comparisons and accepted recovery limits.

1. **Platform team** — Record the product list for each comparison. The [RC.6 verifier](../../tools/release/rc-builds.mjs) and [Apple job](../../tools/native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh) cover Todos and Notes on native platforms. The normalized React comparison covers three sites together. Extend the workers and verifier for each additional identity. Use [Xcode Cloud for Apple builds](./stable.md#build-providers), including a dedicated workflow for new simulator kits.
2. **Product team** — Replace the provisional owner and verify the actual [release and restore artifacts](./registry.md#manifest-contract) by ID, revision and digest. Keep the Exact web artifact separate from the grouped React comparison. Rehearse rollback with an unsent edit. Record simulator results against the tested kit, monitoring, stop conditions and who can restore service.
3. **Platform and product owners** — Review permissions, accessibility and supported OS coverage. Keep the private reports and failed comparisons in restricted storage with an owner and retention period. Record product approval separately. Production identity, multi-instance logout, hardware and distribution remain outside this review.

## Recheck on another Mac

From a full frontend clone, check the frozen tree and the files in that tree. The current CRM manifest has changed since the freeze. Review the differences separately without switching branches.

```sh
(
  set -eu
  lock=vx/handbooks/native/rc6-baseline.json
  base=$(node -p "require('./$lock').frontend.commit")
  test "$(git rev-parse "$base^{tree}")" = "$(node -p "require('./$lock').frontend.tree")"
  node --input-type=module - "$lock" <<'JS'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const lock = JSON.parse(readFileSync(process.argv[2], 'utf8'))
for (const [path, expected] of Object.entries(lock.manifestSha256)) {
  const bytes = execFileSync('git', ['show', lock.frontend.commit + ':' + path])
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, path)
}
JS
  git diff --stat "$base" HEAD -- . ':(exclude)vx/handbooks/native/**'
)
```

For a new implementation, retain this record and start a new [comparison](./rc6.md#freeze-and-compare). Follow the [clean CLI setup](./exact/generator.md#generate-a-pair), [registry checks](./registry.md#add-a-product) and [service recovery](./service-recovery.md#run-from-the-frontend-checkout). The private archive digest identifies the reviewed copy. Only the original provider records establish build provenance.
