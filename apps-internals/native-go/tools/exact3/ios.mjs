import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { checkControls } from '../../../../vx/tools/native/exact3-stage.mjs'
import { invoke } from '../../../../vx/tools/native/exact3.mjs'
import { checkWire } from './ios-wire.mjs'
import { compileMobile, overlayTools } from './mobile.mjs'
import { pilotSources } from './source.mjs'

const digest = (path, magic) => {
  const bytes = readFileSync(path)
  assert.equal(bytes.toString('ascii', 0, 4), magic)
  assert(bytes.length >= 32 && bytes.length <= 32768)
  return createHash('sha256').update(bytes).digest('hex')
}

const base = mkdtempSync(join(tmpdir(), 'vx-go-ios-'))
try {
  overlayTools(base)
  const assets = {}
  for (const [name, files] of Object.entries(pilotSources('ios'))) {
    const { dir, plan, ibc } = compileMobile(base, name, 'ios', files)
    const { result } = invoke(dir, 'check', 'check', 'ios', '--strict')
    assert.equal(result.ok, true)
    assert.equal(result.errors, 0)
    assert.deepEqual(result.holes, [])
    const hashes = { plan: digest(plan, 'EXPL'), ibc: digest(ibc, 'IBC0') }
    const admission = JSON.parse(readFileSync(plan + '.admission.json', 'utf8'))
    assert.equal(admission.digest, hashes.plan)
    assert.equal(admission.role, 'app')
    assert.deepEqual(admission.packages, [])
    assets[name] = hashes
    console.log('PASS iOS strict preview', name)
  }
  const { todos, contract, logic, notes } = assets
  assert.notEqual(todos.plan, contract.plan)
  assert.equal(todos.ibc, contract.ibc)
  assert.equal(contract.plan, logic.plan)
  assert.notEqual(contract.ibc, logic.ibc)
  assert.notEqual(notes.plan, todos.plan)
  assert.notEqual(notes.ibc, todos.ibc)
  const source = resolve(
    import.meta.dirname,
    '../../../../apps/todos-native/exact3'
  )
  checkControls(source, join(base, 'todos'), 'ios', invoke)
  checkWire(base)
  console.log('PASS iOS source and engine only', JSON.stringify(assets))
} finally {
  rmSync(base, { recursive: true, force: true })
}
