import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import {
  productDefinition,
  validateRegistry
} from '../../../vx/tools/native-kit/registry.mjs'
import { indexPath, macCatalog, registerMac } from './exact3/projects.mjs'
import { sources, stage } from './exact3/source.mjs'
import { androidClient, iosClient, listenExact3 } from './pairing.mjs'

const app = 'apps/orders-native'
const rules = 'packages/vx/products/orders'
const row = { key: 'orders', category: 'app', directory: '' }
const pkg = {
  name: 'orders-native',
  private: true,
  dependencies: { '@vx/orders': 'workspace:*' },
  nx: { tags: ['category:app', 'exact:3'] }
}
const manifest = {
  name: 'Orders',
  app: { id: 'app.vezham.orders', name: 'Orders' },
  host: {
    web: {},
    ios: { minimumOS: '17.0', deviceFamily: ['iphone', 'ipad'] },
    android: { applicationId: 'app.vezham.orders', minSdkVersion: 31 },
    macos: { minimumOS: '14.0', window: { width: 900, height: 700 } }
  }
}
const setup = t => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'vx-register-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (path, body) => {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body))
  }
  put(indexPath, [])
  put(app + '/vezham.json', {
    schema: 1,
    name: 'orders',
    shared: '@vx/orders',
    runtime: 'exact3',
    applicationId: manifest.app.id,
    androidApplicationId: manifest.app.id,
    preview: 'isolated',
    capabilities: []
  })
  put(app + '/exact3/app.json', manifest)
  put(app + '/exact3/app.contract', 'component Main:')
  put(app + '/exact3/app.ts', "import { increment } from '@vx/orders'")
  put(rules + '/package.json', { private: true, name: '@vx/orders' })
  put(rules + '/src/index.ts', "export { increment } from './billing/amount'")
  put(rules + '/src/billing/amount.ts', 'export const increment = x => x + 1')
  put(rules + '/src/skip.json', '{}')
  const add = () => {
    const next = registerMac(root, [], row, pkg)
    put(indexPath, next.rows)
    put(app + '/package.json', next.pkg)
    return macCatalog(root)
  }
  return { root, put, add }
}

test('Mac catalog admits 50 additional products and rejects duplicate, unsafe or ambiguous entries', t => {
  const { root, put } = setup(t)
  const products = Array.from({ length: 50 }, (_, i) => ({
    ...row,
    key: 'product-' + i
  }))
  put(indexPath, products)
  const catalog = macCatalog(root)
  assert.equal(catalog.keys.length, 50)
  for (const { key } of products) assert(catalog.allows(key))
  for (const invalid of [
    [row, row],
    [{ ...row, directory: '../nested' }],
    [{ ...row, category: 'toString' }],
    Array.from({ length: 127 }, (_, i) => ({ ...row, key: 'x' + i })),
    ...[
      '../todos',
      'notes',
      'todos',
      'retry',
      'quit',
      'inventory',
      'constructor',
      'orders-native',
      'a'.repeat(64)
    ].map(key => [{ ...row, key }])
  ]) {
    put(indexPath, invalid)
    assert.throws(() => macCatalog(root))
  }
  put(indexPath, [row])
  assert(!catalog.allows(row.key))
  assert.throws(() => catalog.keys.push(row.key))
})

test('registered Mac projects reload nested private rules and stay out of both mobile clients', async t => {
  const { root, put, add } = setup(t)
  const catalog = add()
  for (const key of ['todos', 'notes'])
    assert.equal(catalog.path(key), join(root, 'apps', key + '-native'))
  assert.throws(() => catalog.path('other'), /Unregistered/)
  const files = sources('orders', catalog)
  assert.equal(files['app.ts'], "import { increment } from './rules/index'")
  assert(!('rules/skip.json' in files))
  const copy = join(root, 'preview')
  stage(copy, files)
  assert.equal(
    readFileSync(join(copy, 'rules/billing/amount.ts'), 'utf8'),
    files['rules/billing/amount.ts']
  )
  put(rules + '/src/billing/amount.ts', 'export const increment = x => x + 2')
  assert.notEqual(
    sources('orders', catalog)['rules/billing/amount.ts'],
    files['rules/billing/amount.ts']
  )
  for (const client of [androidClient, iosClient])
    await assert.rejects(
      listenExact3({ project: 'orders', catalog, client }),
      /Unknown Exact 3/
    )
  await assert.rejects(listenExact3({ project: 'orders' }), /Unknown Exact 3/)
  assert.throws(() => sources('orders'), /Unknown Exact 3/)
  assert.throws(() => stage(join(root, 'bad'), { 'rules/../app.ts': 'oops' }))
})

test('Mac registration refuses conflicting targets, host permissions, foreign packages and links', t => {
  const { root, put, add } = setup(t)
  for (const invalid of [
    { ...pkg, private: false },
    { ...pkg, name: 'other-native' },
    { ...pkg, nx: { tags: ['category:app'] } },
    { ...pkg, scripts: { 'dev-exact3-mac': 'unrelated' } },
    { ...pkg, scripts: { dev: 'unrelated' } },
    { ...pkg, nx: { ...pkg.nx, targets: { preview: { cache: true } } } },
    {
      ...pkg,
      nx: { ...pkg.nx, targets: { 'dev-exact3-mac': { cache: true } } }
    }
  ])
    assert.throws(() => registerMac(root, [], row, invalid))
  const catalog = add()
  put(app + '/exact3/app.json', { ...manifest, auth: {} })
  assert.throws(() => sources('orders', catalog), /offline/)
  put(app + '/exact3/app.json', manifest)
  put(rules + '/package.json', { private: true, name: '@vx/other' })
  assert.throws(() => add(), /private shared rules/)
  put(rules + '/package.json', { private: true, name: '@vx/orders' })
  symlinkSync(root, join(root, rules, 'src/redirect'))
  assert.throws(() => sources('orders', catalog), /linked product/)
})

test('registry checks 50 IDs and refuses privilege changes and identity collisions', t => {
  const { put, add } = setup(t)
  const catalog = add()
  const original = productDefinition(catalog.path('orders'), 'orders')
  const rows = Array.from({ length: 50 }, (_, i) => ({
    ...original,
    name: 'item' + i,
    applicationId: 'app.vezham.item' + i,
    androidApplicationId: 'app.vezham.item' + i
  }))
  assert.equal(validateRegistry(rows).length, 50)
  for (const key of ['applicationId', 'androidApplicationId', 'name'])
    assert.throws(
      () => validateRegistry([...rows, { ...original, [key]: rows[0][key] }]),
      /Duplicate/
    )
  for (const delta of [
    { capabilities: ['network'] },
    { preview: 'adapter' },
    { shared: '@vx/billing' },
    { runtime: 'exact2' },
    { applicationId: 'app.vezham.other' },
    { extra: true }
  ]) {
    put(app + '/vezham.json', { ...original, ...delta })
    assert.throws(() => catalog.read('orders'), /Unsupported/)
  }
})

test('registration keeps host, built-in, lab and rollback identities separate before writing', t => {
  const { root, put, add } = setup(t)
  const definition = productDefinition(join(root, app), 'orders')
  const index = readFileSync(join(root, indexPath), 'utf8')
  const workspace = join(import.meta.dirname, '../../..')
  // vx-bot/NOTE: Old installations still own their IDs even after removal of their sources.
  const identities = [
    'app.vezham.native.go',
    'app.vezham.todos',
    'app.vezham.todos.lab',
    'app.vezham.notes',
    'app.vezham.reminders',
    'app.vezham.reminders.lab',
    ...[
      'apps/todos-native/exact3/app.json',
      'apps/todos-native/exact3/connected/app.json',
      'apps/notes-native/exact3/app.json',
      'apps/crm-native/exact3/connected/app.json'
    ].map(
      path => JSON.parse(readFileSync(join(workspace, path), 'utf8')).app.id
    )
  ]
  for (const applicationId of [...identities, 'APP.VEZHAM.NATIVE.GO.EXACT3']) {
    put(app + '/exact3/app.json', {
      ...manifest,
      app: { ...manifest.app, id: applicationId },
      host: {
        ...manifest.host,
        android: { ...manifest.host.android, applicationId }
      }
    })
    put(app + '/vezham.json', {
      ...definition,
      applicationId,
      androidApplicationId: applicationId
    })
    assert.throws(add, /Duplicate or reserved/)
    assert.throws(
      () =>
        validateRegistry([
          { ...definition, androidApplicationId: applicationId }
        ]),
      /Duplicate or reserved/
    )
  }
  assert.equal(readFileSync(join(root, indexPath), 'utf8'), index)
})

test('the approved adapter IDs cannot move to a different standalone app', () => {
  for (const key of ['todos', 'notes']) {
    const definition = productDefinition(macCatalog().path(key), key)
    validateRegistry([definition])
    for (const field of ['applicationId', 'androidApplicationId']) {
      assert.throws(
        () =>
          validateRegistry([{ ...definition, [field]: 'app.vezham.another' }]),
        /Unexpected adapter ID/
      )
    }
  }
})

test('registration stages only declared native controls from the pending Nx manifest', t => {
  const { root, put } = setup(t)
  const dependency = {
    ...pkg,
    dependencies: { ...pkg.dependencies, '@vx/native': 'workspace:*' }
  }
  assert.throws(() => registerMac(root, [], row, dependency), /ENOENT/)
  put('packages/vx/native/exact3/index.contract', 'component Example:')
  put('packages/vx/native/exact3/controls.contract', 'style Control:')
  const next = registerMac(root, [], row, dependency)
  put(indexPath, next.rows)
  put(app + '/package.json', next.pkg)
  const files = macCatalog(root).read(row.key)
  assert.equal(files['ui.contract'], 'component Example:')
  assert.equal(files['controls.contract'], 'style Control:')
  assert(!Object.hasOwn(files, 'controls.web.contract'))
})
