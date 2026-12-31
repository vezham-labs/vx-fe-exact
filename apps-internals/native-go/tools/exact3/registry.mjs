import assert from 'node:assert/strict'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { isProduct } from '../catalog.mjs'

// vx-bot/NOTE: Standalone capabilities never flow into a preview. Only reviewed adapters
// can replace a connected product with an isolated in-memory implementation.
const adapters = new Map([
  [
    'todos',
    {
      id: 'app.vezham.todos.exact3.connected',
      capabilities: ['storage', 'network', 'identity']
    }
  ],
  ['notes', { id: 'app.vezham.notes.exact3', capabilities: ['storage'] }]
])
export const builtins = Object.freeze([...adapters.keys()])

const json = path => {
  assert.equal(realpathSync(path), path, 'Refusing linked project files')
  const stat = lstatSync(path)
  assert(stat.isFile() && stat.size <= 65536, 'Invalid project manifest')
  return JSON.parse(readFileSync(path, 'utf8'))
}

export const productDefinition = (root, name) => {
  assert(isProduct(name) && !name.endsWith('-native'), 'Invalid project name')
  const definition = json(join(root, 'vezham.json'))
  const adapter = adapters.has(name)
  const app = json(
    join(root, 'exact3', ...(name === 'todos' ? ['connected'] : []), 'app.json')
  )
  const applicationId = app.app.id
  assert.equal(typeof applicationId, 'string')
  assert(
    applicationId.length <= 255 &&
      /^[A-Za-z][A-Za-z0-9-]*(?:[.][A-Za-z][A-Za-z0-9-]*)+$/.test(
        applicationId
      ),
    'Invalid application ID'
  )
  const androidApplicationId = applicationId.replaceAll('-', '_')
  if (!adapter) {
    assert.deepEqual(
      Object.keys(app).sort(),
      ['app', 'host', 'name'],
      'Expected offline application'
    )
    assert.equal(
      app.host.android.applicationId,
      androidApplicationId,
      'Android ID drift'
    )
    assert.deepEqual(Object.keys(app.host).sort(), [
      'android',
      'ios',
      'macos',
      'web'
    ])
    assert.deepEqual(app.host.ios, {
      minimumOS: '17.0',
      deviceFamily: ['iphone', 'ipad']
    })
    assert.deepEqual(app.host.android, {
      applicationId: androidApplicationId,
      minSdkVersion: 31
    })
    assert.deepEqual(app.host.web, {})
  }
  assert.deepEqual(
    definition,
    {
      schema: 1,
      name,
      shared: '@vx/' + name,
      runtime: 'exact3',
      applicationId,
      androidApplicationId,
      preview: adapter ? 'adapter' : 'isolated',
      capabilities: adapters.get(name)?.capabilities ?? []
    },
    'Unsupported capabilities, identity or manifest for ' + name
  )
  return definition
}

// vx-bot/NOTE: Registration receives only generated rows, even when the built-in
// adapters are installed. Keep lab and rollback identities separate on shared devices.
const reserved = [
  'app.vezham.native.go.exact3',
  'app.vezham.todos.exact3',
  'app.vezham.crm.exact3.lab',
  'app.vezham.native.go',
  'app.vezham.todos',
  'app.vezham.todos.lab',
  'app.vezham.notes',
  'app.vezham.reminders',
  'app.vezham.reminders.lab',
  ...Array.from(adapters.values(), adapter => adapter.id)
]

export const validateRegistry = rows => {
  const names = new Set()
  const apple = new Set(reserved)
  const android = new Set(reserved)
  for (const row of rows) {
    assert(!names.has(row.name), 'Duplicate product name')
    names.add(row.name)
    const adapter = adapters.get(row.name)
    for (const [known, value] of [
      [apple, row.applicationId],
      [android, row.androidApplicationId]
    ]) {
      if (adapter) {
        assert.equal(value, adapter.id, 'Unexpected adapter ID for ' + row.name)
        continue
      }
      const id = value.toLowerCase()
      assert(!known.has(id), 'Duplicate or reserved application ID: ' + id)
      known.add(id)
    }
  }
  return rows
}
