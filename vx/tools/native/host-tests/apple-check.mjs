import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { stageAppleAccount } from '../../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { exerciseAccount } from './account-flow.mjs'
import { withIssuer } from './account-issuer.mjs'
import { exerciseRecovery } from './account-recovery.mjs'
import { buildAccount } from './apple-account.mjs'
import { exerciseCredentials } from './apple-credentials.mjs'
import { stage } from './session.mjs'

assert(
  process.env.TODO_API_BIN,
  'Set TODO_API_BIN to the Go API with native OAuth support'
)
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vx-apple-account-')))
try {
  const todos = await stage(dir, 'todos', 'ios', stageAppleAccount)
  const start = buildAccount(dir)
  await withIssuer(dir, async fixture => {
    await exerciseAccount(dir, start, todos, fixture, exerciseCredentials)
    await exerciseRecovery(dir, start, todos, fixture)
    console.log(
      'PASS Apple recovery issuer checks',
      JSON.stringify(fixture.checks)
    )
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
