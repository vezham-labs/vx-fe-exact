import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { checkReceipt, hash, host, json, pin, products } from './previews.mjs'

test('host and product launchers use the approved Exact revision and distinct identities', () => {
  assert.match(pin, /^[a-f0-9]{40}$/)
  assert.equal(
    pin,
    json(join(products.todos, '../../vx/tools/native/ios-projects.json'))[
      'todos-native'
    ].exact
  )
  assert(
    readFileSync(join(products.todos, 'exact2.mjs'), 'utf8').includes(
      'const commit = "' + pin + '";'
    )
  )
  assert.equal(host.id, 'app.vezham.native.go')
  assert.equal(host.app.id, host.id)
  assert.equal(
    json(join(products.todos, 'app.json')).app.id,
    'app.vezham.todos'
  )
})

test('only unprivileged, matching plan and module pairs can be packaged', () => {
  const plan = Buffer.from('plan')
  const module = Buffer.from('module')
  const receipt = {
    appId: host.id,
    grants: '',
    rustSources: [],
    backendOrigin: null,
    surfaces: {},
    androidPermissions: [],
    grantSources: [],
    version: 1,
    abi: 1,
    plan: { bytes: plan.length, sha256: hash(plan) },
    module: { bytes: module.length, sha256: hash(module) }
  }
  checkReceipt(receipt, plan, module)
  for (const change of [
    { appId: 'app.vezham.todos' },
    { grants: 'camera' },
    { androidPermissions: ['camera'] },
    { grantSources: ['camera'] },
    { version: 2 },
    { abi: 3 },
    { rustSources: ['worker'] },
    { surfaces: { tools: true } },
    { backendOrigin: 'https://example.com' }
  ]) {
    assert.throws(() => checkReceipt({ ...receipt, ...change }, plan, module))
  }
  assert.throws(() => checkReceipt(receipt, module, module))
  assert.throws(() => checkReceipt(receipt, plan, plan))
})
