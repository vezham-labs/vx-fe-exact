# Native product registry

Use one `vezham.json` in each native project. A registered app supplies its own build inputs. Native Go, Nx, the platform job planner and the release inventory use the [same reader](../../tools/native-kit/registry.mjs). The [registration index](../../../apps-internals/native-go/exact3-projects.json) stores locations for generated projects. The CLI maintains that file and the host's Nx dependencies together.

## Add a product

1. Follow the [generator and registration steps](./exact/generator.md#preview-a-generated-product-on-the-mac). Use the same category and group for both. Inspect the generated package, source, standalone IDs and shared rules. The command for `check-ins` below is an example.
2. Run the checks below in the frontend workspace. A new isolated product must appear once in the inventory and four times in the plan. Resolve any missing Nx edge, conflicting ID or unsupported capability before merging.
3. Use the [Reminders manifest](../../../apps/reminders-native/vezham.json) as the schema 2 example for isolated apps. Keep the generated name, shared package and IDs. Assign a real team slug before release review. Run the inventory again and inspect the release record.

```sh
pnpm nx run native-go:inventory --skipNxCache
pnpm nx run native-go:build-plan --skipNxCache
pnpm nx run native-go:release-records --skipNxCache
pnpm nx run-many -p check-ins-native -t check-web check-native check-ios check-android --parallel=2 --skipNxCache
```

The pinned CLI emits schema 2 for isolated apps. Use `--owner` to assign a team at creation. Existing schema 1 records are accepted as `unassigned` for compatibility, with SDK 3, internal checks, no grants and no approval. Run `@vx-cli/native:migrate` to upgrade an unmodified generated record. The migration refuses custom manifests and release settings.

## Manifest contract

| Field                                        | Rule                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`, `shared`, `runtime`                  | Use the product slug, `@vx/<slug>` and `exact3`. The native Nx project is `<slug>-native`.                                                                                                                                                                                                                               |
| `applicationId`, `androidApplicationId`      | Match the Exact host. Generated Android IDs use underscores in place of hyphens. Check collisions ignoring case, including the reserved historical and lab IDs.                                                                                                                                                          |
| `owner`                                      | `vezham-native` owns acceptance and rollback for Todos, Notes and registered CRM. The Reminders owner remains provisional. See [qualification](./qualification.md).                                                                                                                                                      |
| `sdk.min` and `sdk.max`                      | Inclusive Exact API generation range. It must contain 3. The [engine commit and host protocol](../../tools/native-kit/exact3-runtime.mjs) are pinned separately from OS deployment floors.                                                                                                                               |
| `adapter` and `preview`                      | Generated apps start with `isolated` for both. Standalone CRM uses `local-drafts` and keeps `isolated` previews. Privileged adapters require reviewed implementations bound to the registered identities.                                                                                                                |
| `capabilities`, `grants` and `runtimeGrants` | Declare standalone capabilities, host grants and TypeScript grants separately. Only the Todos Apple deployment receives `auth.redirect`. Todos uses `clock` in standalone TypeScript. Only the registered CRM adapter requests `storage.persist` for the two reviewed settings. Native Go receives none of these grants. |
| `release`                                    | The channel is `internal` or `candidate`. Populate `approved` and `rollback` only for reviewed build records that meet the contract below.                                                                                                                                                                               |

The [v1.0 internal acceptance record](./v1.0-internal.json) identifies the three approved products and each platform’s recovery pair. The manifests stay on `internal` with both build fields null. Web, Apple and Android recovery kits came from different source revisions. Combining those artifacts into one build record would misstate their source.

Each build record contains a 40-character Git `commit` and an `artifacts` object keyed by `web`, `macos`, `ios` and `android`. Each artifact records its application `id` and 64-character lowercase `sha256` digest. The web key identifies the Exact web target. A candidate needs both records with different commits. The validator checks structure and identity. Owners must independently verify provenance, retrieval, the digest and a successful restore. A manifest edit cannot confer release approval. Keep tokens, signing assets, private links and customer data outside the repository.

## Select a provider

| Mode                         | Identity and transport         | Storage and source                                                                                                                                                                                                                |
| ---------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native Go                    | No product identity or network | Per-session memory. Notes uses its [session controller](../../../apps/notes-native/exact3/session.contract) and the same editor view as the standalone app.                                                                       |
| Generated app                | No account or network          | Isolated product rules. The [runner](../../tools/native/exact3-product.mjs) validates both the app manifest and host before staging.                                                                                              |
| CRM standalone               | No account or network          | [Local drafts](./crm.md#offline-drafts) in Exact settings. No shared Keychain group or service.                                                                                                                                   |
| Notes standalone             | No account or network          | Browser storage or SQLite through the [storage controller](../../../apps/notes-native/exact3/storage.contract).                                                                                                                   |
| Todos lab                    | Test accounts and loopback     | Browser storage or SQLite. The lab chooses its own account selector, profile functions and database provider.                                                                                                                     |
| Todos account and deployment | OIDC and HTTPS                 | Private SQLite and platform credentials. The [account stager](../../../apps/todos-native/exact3/connected/native-account/stage.mjs) selects dedicated Swift or Kotlin providers. Deployment inputs are validated public settings. |

The [stager](../../tools/native-kit/exact3-stage.mjs) composes explicit Contract sections and TypeScript bindings. Lab and signed-in flows share the task list, actions and sync rules. The standalone sign-in flow never edits the lab provider or searches for names inside Swift, TypeScript or Contract to replace account behavior. Import relocation and the browser swipe adjustment remain presentation and bundling steps. Live-edit test fixtures still deliberately change test strings.

Do not grant a new app network, identity or storage access by modifying JSON alone. Add and test a new adapter, its isolated preview and the platform-specific recovery path. The independent CRM network lab has its own ID and stays separate from the isolated CRM product.

## Run platform jobs

Push QA validates the registry, the generated plan and the release records when the [QA workflow](../../../.github/workflows/qa.yml) runs. Use the manual [Exact 3 product checks](../../../.github/workflows/exact3-products.yml) workflow for web and Android at a reviewed `timeline` commit. Follow the [build provider policy](./stable.md#build-providers) for macOS and iOS. Use Xcode Cloud for Apple builds. Keep a missing Apple workflow pending.

- Choose one product slug, or explicitly enter `*` to check every registered product on one platform. Use a single product for ordinary edits. Whole-portfolio runs consume one job per app.
- Choose `web` or `android` on GitHub. The local planner also supports `macos` and `ios`. The worker revalidates the exact matrix row against the checked-out registry and invokes the corresponding Nx target. Two jobs can run concurrently. Registration allows up to 128 products including the two built-in adapters.
- Inspect `product-check.json` in the successful job artifact. It binds the product, commit, target, adapter and release metadata. The workflow retains it for 14 days. It contains no app binary. Use the [independent build and restore gates](./stable.md#work-through-stable) for release evidence.

To inspect the same plan locally without starting a hosted job, run the following from a clean checkout.

```sh
VX_COMMIT="$(git rev-parse HEAD)" VX_PRODUCT=crm VX_TARGET=web \
  node vx/tools/native-kit/product-jobs.mjs plan
```

For a failed change, restore the previous compatible app manifests and adapter sources together. Repeat the inventory, provider tests and affected platform checks. Preserve the user's database and pending edits. Follow the [recovery procedure](./service-recovery.md) for a deployed application.
