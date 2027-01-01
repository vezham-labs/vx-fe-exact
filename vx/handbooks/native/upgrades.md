# Exact 3 upgrade review

## v1.0.1 compatibility checks

Start from [the approved v1.0 checkout](https://github.com/vezham-labs/vx-fe-exact/commit/15de1a104fc2e2b8d3c414e1759a065c4f4e93c7) and keep the [approval record](./v1.0-internal.json) and RC.6 lock unchanged. The first check covers the historical approval, its 24 distinct recovery digests and its framework lock. The second exercises the three Native Go source edits against an independent checkout. It reads committed files, applies the transforms in a disposable directory and never builds the candidate.

```sh
pnpm nx run native-go:test-host --skipNxCache
EXACT3="$candidate_checkout" VX_CANDIDATE="$reviewed_exact_sha" \
  pnpm nx run native-go:check-upgrade --skipNxCache
```

Use a full 40-character revision. Without `VX_CANDIDATE` the check requires the workspace pin. Run it before installing or building an SDK. Keep all changes on the upgrade branch during review. A passing source check does not prove the host starts or retains work. Compare installed behavior and recovery under the new engine before approving a replacement. Performance tuning and distribution remain deferred.
