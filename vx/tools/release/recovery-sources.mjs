import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { hash } from '../native-kit/exact3-payload.mjs'
import { env, invoke, prepareAndroidTools } from '../native-kit/exact3.mjs'
import { earlier, stageRecovery } from './recovery-inputs.mjs'

// vx-bot/NOTE: Stage the same isolated inputs as each recovery worker. This only checks source compatibility.
const root = mkdtempSync(join(tmpdir(), 'vx-recovery-check-'))
const tools = env.EXACT_TS_TOOLS_DIR
try {
  for (const target of ['macos', 'ios', 'android']) {
    if (target === 'android') prepareAndroidTools(root)
    for (const product of Object.keys(earlier)) {
      const hashes = new Set()
      for (const version of ['current', 'previous']) {
        const label = [target, product, version].join('-')
        const source = join(root, label)
        const inputs = stageRecovery(source, product, target, version)
        const digest = hash(JSON.stringify(inputs))
        const { result } = invoke(source, 'check', 'check', target, '--strict')
        assert.equal(result.ok, true, label)
        assert.equal(result.errors, 0, label)
        assert.deepEqual(result.holes, [], label)
        hashes.add(digest)
        console.log('PASS source', label, digest)
      }
      assert.equal(hashes.size, 2, 'Expected distinct inputs for ' + product)
    }
  }
} finally {
  if (tools === undefined) delete env.EXACT_TS_TOOLS_DIR
  else env.EXACT_TS_TOOLS_DIR = tools
  rmSync(root, { recursive: true, force: true })
}
