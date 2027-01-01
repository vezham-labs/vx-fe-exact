# Vezham Native v1.2

Two workstreams share the [v1.1 engine and host](./upgrades.md). Keep the [v1.0 acceptance record](./qualification.md) and its recovery kits available. Performance, production rollout, physical devices and the ExactBot experiment are outside this work.

## v1.1.1 standalone qualification

Use the published frontend [23dc41aa](https://github.com/vezham-labs/vx-fe-exact/commit/23dc41aa7572263f380db124cbb9640a8ab1e754) and Exact 3 `55ff8f57`. Keep the three product identities and the connected CRM experiment separate. Verify network permissions, signed emulator APKs or simulator application identities and all six package digests per platform using [the recovery procedure](./native-recovery.md). Keep private build reports outside the source repository.

Record three launches in the same disposable profile per product and platform. Seed with the current client, install the previous client in place, then return to the current client. Check the preserved data on both replacements. Do not erase, uninstall, or reuse another session’s device.

| Product         | Required evidence                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Connected Todos | The pending operation keeps its ID through both replacements. Replay against a synthetic workspace produces one receipt.                  |
| Notes           | Save the entry before leaving. Recover its exact content and reject an incompatible future schema without modifying it.                   |
| Offline CRM     | Recover both a saved contact note and a newer unsent draft in the right workspace. Pause editing on a client that cannot preserve drafts. |

Use the [private Apple and Android kits](./native-recovery.md#build-and-collect) for installation checks. Check iPhone, iPad, Duo at 0°, 130°, 180° and closed again, then the Android emulator via Rex on the lab Mac. Log the revision of each result. Compiler checks, session previews, historical recovery, and current standalone installations are separate evidence.

### Results

The local browser runs on `23dc41aa` passed `test-web` for Todos, Notes and CRM. With `CRM_RESTORE_EXACT3` set to the approved v1.0 SDK, `crm-native:test-restore-web` passed both rollback paths. The approved app and the earlier `277d5f36` client each preserved the two current slots on return. Standalone native qualification remains open.

## Native Playground

Use the existing [native controls](./controls.md) in an internal, disposable component showcase. Include editing, validation, dates, selection, confirmation, lists, tables, status feedback and workspace controls. Use the host appearance, adapt to narrow and wide screens, and keep English and Tamil labels alongside the existing catalog's Arabic regression coverage. Test with synthetic records only.

[HeroUI Native dialogs](https://heroui.com/en/docs/native/components/dialog), [HeroUI Pro Segment](https://heroui.pro/docs/react/components/segment), [DataGrid](https://heroui.pro/docs/react/components/data-grid) and [EmptyState](https://heroui.pro/docs/react/components/empty-state) inform the interaction design. Keep control behavior in Contract and use the platform controls supplied by Exact. No Pro source, production identity, runtime grants or customer records belong in the showcase.
