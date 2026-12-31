# CI

---

- sync: ci
- version: 2026-10-31-00:00:00
- @vx/fe-kit: 26.0.2

## Node runtime

The [QA installer](../../.github/actions/qa-install/action.yml) and npm release
jobs select Node from root `package.json` through `node-version-file`. `engines.node: "24.x"` keeps CI on
Node 24 while allowing patch and minor updates. pnpm uses the manifest's
`packageManager` version. Update the root manifest to change either baseline;
workflow-level `NODE_VERSION` overrides are reserved for explicit exceptions.
Keep the root Node declaration in place for the QA installer.

## Exact 3 checks in QA

The [test job](../../.github/workflows/qa.yml) runs these targets separately
from the ordinary Nx `test` target. They use Node 24 and the installed
frontend dependencies. Run them without a backend checkout or simulator.

```sh
pnpm nx run todos-native:test-exact3-migration --skipNxCache &&
pnpm nx run notes-native:test-exact3-measure --skipNxCache
```

The Todos tests exercise SQLite migration and recovery, account-scoped
receipts and measurement validation. The Notes tests validate the data
and timing checks for large notebooks. The [Native Go workflow test](../../apps-internals/native-go/tools/exact3-qa.test.mjs)
requires both commands in QA. For the full browser and Mac workloads,
use the [release measurements](./native/rollout.md#full-list-recovery-on-31-december-2026).

## Release summary

The release results include **Packages published** as `published / total publishable`,
for example `5/8`. The denominator includes every workspace project with an
`nx-release-publish` target, including packages outside the selected release.
The numerator counts successful publish results for selected packages with a new
version. Dry runs and no-change runs report `0/8`; unknown publish results display
`—/8`. Nx treats an already-published version as a successful publish result.

The runner writes the counts to `GITHUB_OUTPUT`; the shared release action and
workflow forward them to the shared summary action. Callers without these outputs
keep their existing summary. See [Release](release.md#package-release-workflow).

## Code audits

QA runs Fallow and React Doctor in parallel with the other checks. Both tools
must meet the configured `minimumScore`; lower or unavailable scores fail the
audit job. Both tools run even if one fails.

See [Code audits](audits.md) for commands, configuration, dependency exceptions,
coverage settings, scores, and reports.
