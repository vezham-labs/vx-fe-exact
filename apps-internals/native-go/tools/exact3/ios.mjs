import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { checkControls } from '../../../../vx/tools/native-kit/exact3-stage.mjs'
import { env, invoke } from '../../../../vx/tools/native-kit/exact3.mjs'
import { registered } from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import { mobileStep } from './android-link.mjs'
import { iosEdits } from './ios-overlay.mjs'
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
  // vx-bot/NOTE: Exercise the exact source anchors without editing the pinned checkout.
  const builder = iosEdits(join(env.EXACT_ROOT, 'apple'))[
    'tool/src/build/prebuilt.rs'
  ]
  const minimum = builder.indexOf(
    'opts.minimum_os = swift_link::deployment_target('
  )
  const options = builder.indexOf('let mut opts = publication::plist_options(')
  assert(options >= 0 && minimum > options)
  assert(minimum < builder.indexOf('render_info_plist(&opts)'))
  console.log('PASS resident app minimum applied before signing')
  overlayTools(base)
  const assets = {}
  const sources = pilotSources('ios')
  if (registered) sources.registered = mobileStep('ios', 'registered').files
  for (const [name, files] of Object.entries(sources)) {
    const { dir, plan, ibc, sites } = compileMobile(base, name, 'ios', files)
    const { result } = invoke(dir, 'check', 'check', 'ios', '--strict')
    assert.equal(result.ok, true)
    assert.equal(result.errors, 0)
    assert.deepEqual(result.holes, [])
    const hashes = {
      plan: digest(plan, 'EXPL'),
      ibc: digest(ibc, 'IBC0'),
      sites: digest(sites, 'XST\x01')
    }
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
  assert.notEqual(todos.sites, contract.sites)
  assert.equal(contract.sites, logic.sites)
  assert.equal(contract.plan, logic.plan)
  assert.notEqual(contract.ibc, logic.ibc)
  assert.notEqual(notes.plan, todos.plan)
  assert.notEqual(notes.ibc, todos.ibc)
  const source = resolve(
    import.meta.dirname,
    '../../../../apps/todos-native/exact3'
  )
  checkControls(source, join(base, 'todos'), 'ios', invoke)
  await checkWire(base)
  console.log('PASS iOS source and engine only', JSON.stringify(assets))
} finally {
  rmSync(base, { recursive: true, force: true })
}
