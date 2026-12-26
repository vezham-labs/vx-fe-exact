import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { verifyConnected } from '../../../vx/tools/native/connected-check.mjs'
import { prepareWorkspaceMac } from '../../../vx/tools/native/workspace-mac.mjs'

const folder = mkdtempSync(join(tmpdir(), 'vx-workspace-client-'))
try {
  const mac = prepareWorkspaceMac(folder)
  const checks = []
  const seeds = []
  await verifyConnected({
    product: 'todos',
    workspaces: true,
    binary: process.env.TODO_API_BIN,
    port: mac.port,
    launch: ({ first, seed }) => {
      seeds.push(seed)
      return mac.start(first, seed)
    },
    record: result => {
      checks.push(result)
      console.log(result)
    }
  })
  assert.equal(checks.length, 9)
  assert.deepEqual(seeds, [1, 2, 3, 4, 5])
  mac.checkStorage()
  console.log(
    'PASS Mac rehearsal of the connected Todos scenario across five launches and three local stores'
  )
} finally {
  rmSync(folder, { recursive: true, force: true })
}
