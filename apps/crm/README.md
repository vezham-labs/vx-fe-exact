# Vezham CRM

This internal [component pilot](../../vx/handbooks/native/crm.md) uses synthetic data. Enter test notes only. The React and Exact 3 screens share [TypeScript rules](../../packages/vx/products/crm/src/index.ts).

- Run `pnpm nx run crm:dev` to work on the React presentation with local CSS.
- Run `pnpm nx run crm-native:dev` to try the native presentation with Native Go.
- Run `pnpm nx run @vx/crm:test` for directory and conflict rules.
- Run `NODE_ENV=production V_IS_DEBUG=false pnpm nx run crm-e2e:e2e --retries=0` for the React browser scenarios. Nx builds the app first.
