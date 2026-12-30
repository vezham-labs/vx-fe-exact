# reminders-native

Use [Exact 3](../../vx/handbooks/native/exact/defaults.md) and the pinned
`EXACT3` checkout. Run `./exact.mjs --help` from this project for commands.
Edit the Contract view and TypeScript adapter in `exact3/`. Keep product rules in `packages/vx/products/reminders`.

Run `pnpm nx run reminders-native:check-native` and `pnpm nx run reminders-native:test-mac`
from the repository root. Use `check-ios` and `check-android` for local
compiler checks. Use a verified hosted kit for simulator evidence.

The root app files and `exact2.mjs` belong to the frozen Exact 2 rollback.
Leave the old checkout, signed artifacts and user databases untouched.
