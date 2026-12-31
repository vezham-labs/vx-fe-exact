# native-go

Use [Exact 3](../../vx/handbooks/native/exact/defaults.md) and the pinned
`EXACT3` checkout. Run `./exact.mjs --help` from this project for commands.
Use `tools/exact3/` for the Mac and mobile clients and `exact3-projects.json` for registered Mac previews.

Run `pnpm nx run native-go:check-native` and `pnpm nx run native-go:test-mac`
from the repository root. Use `check-ios` and `check-android` for local
compiler checks. Use a verified hosted kit for simulator evidence.

Keep historical storage fixtures isolated from user data. See the [release plan](../../vx/handbooks/native/stable.md).
