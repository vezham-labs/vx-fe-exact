import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  discover,
  fields,
  isProduct,
  location,
  register,
  registration
} from './catalog.mjs'
import { bundled, pin, products } from './previews.mjs'

test('a private Nx app can register once without changing the binary or granting arbitrary source access', t => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'vx-reg-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const app = (key, enabled = true) => {
    const dir = join(root, 'apps', key + '-native')
    mkdirSync(dir, { recursive: true })
    const pkg = {
      name: key + '-native',
      private: true,
      nx: { tags: ['category:app'] }
    }
    const next = register(pkg, key)
    assert.deepEqual(register(next, key), next)
    assert.deepEqual(Object.keys(next.nx.targets.preview.configurations), [
      'macos',
      'iphone',
      'ipad',
      'android',
      'duo'
    ])
    assert.equal(next.nx.targets.preview.cache, false)
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify(enabled ? next : pkg)
    )
    writeFileSync(join(dir, 'exact.mjs'), 'const commit = "' + pin + '";')
    writeFileSync(join(dir, 'app.json'), '{}')
    writeFileSync(join(dir, 'tsconfig.json'), '{"compilerOptions":{}}')
    return dir
  }
  app('private', false)
  for (let n = 1; n <= 51; n++) app('pilot-' + n)
  const found = discover(root, pin)
  assert.equal(Object.keys(found).length, 51)
  assert(!found.private)
  assert.equal(Object.keys(bundled).length, 2)
  assert.equal(products.todos, bundled.todos)
  const crm = app('crm')
  const shared = '../../packages/vx/products/crm/src'
  writeFileSync(
    join(crm, 'app.json'),
    JSON.stringify({ typescript: { sources: { core: shared } } })
  )
  writeFileSync(
    join(crm, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { paths: { '@vx/crm': [shared + '/index.ts'] } }
    })
  )
  assert.equal(fields('crm', crm).rules, shared + '/index.ts')
  assert.throws(() => fields('todos', crm))
  assert.throws(() => discover(root, 'wrong-pin'))
  for (const key of [
    '../../bad',
    '__proto__',
    'inventory',
    'x.y',
    '1',
    'a-',
    'a'.repeat(64)
  ])
    assert(!isProduct(key))
  assert.throws(() =>
    register(
      { name: 'crm-native', private: true, scripts: { dev: 'custom' } },
      'crm'
    )
  )
})

test('nested products use their own rules and cannot shadow another category', t => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'vx-groups-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const key = 'field-notes'
  for (const bad of ['../escape', '/outside', 'a//b', 'ops/..', 'ops;echo']) {
    assert.throws(() => location(key, 'app', bad))
  }
  const options = [key, 'internal', 'ops/mobile']
  const { path, offset } = location(...options)
  const dir = join(root, path)
  assert.equal(path, 'apps-internals/ops/mobile/field-notes-native')
  const shared = offset + 'packages/vx/products/field-notes/src'
  const rules = join(dir, shared)
  mkdirSync(dir, { recursive: true })
  mkdirSync(rules, { recursive: true })
  writeFileSync(join(rules, 'index.ts'), '')
  for (const name of ['app.contract', 'app.ts'])
    writeFileSync(join(dir, name), '')
  writeFileSync(join(dir, 'exact.mjs'), 'const commit = "' + pin + '";')
  writeFileSync(
    join(dir, 'app.json'),
    JSON.stringify({ typescript: { sources: { core: shared } } })
  )
  const types = {
    compilerOptions: { paths: { '@vx/field-notes': [shared + '/index.ts'] } }
  }
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(types))
  const file = join(dir, 'package.json')
  writeFileSync(file, JSON.stringify({ name: key + '-native', private: true }))
  const next = registration(root, pin, ...options)
  assert.equal(
    next.scripts.dev,
    'node ../../../../apps-internals/native-go/tools/dev.mjs'
  )
  assert.equal(
    next.nx.targets.preview.configurations.ipad.command,
    'node ../../../../apps-internals/native-go/tools/preview.mjs ipad'
  )
  writeFileSync(file, JSON.stringify(next))
  assert.deepEqual(discover(root, pin), { [key]: dir })
  assert.throws(() => registration(root, 'bad', ...options), /revision/)
  const duplicate = join(root, 'apps', key + '-native')
  mkdirSync(duplicate, { recursive: true })
  for (const f of ['package.json', 'exact.mjs', 'app.ts', 'app.contract'])
    writeFileSync(join(duplicate, f), readFileSync(join(dir, f)))
  writeFileSync(join(duplicate, 'app.json'), '{}')
  writeFileSync(join(duplicate, 'tsconfig.json'), '{"compilerOptions":{}}')
  assert.throws(() => discover(root, pin), /Duplicate/)
})
