import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { discover, fields, isProduct, register } from './catalog.mjs'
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
      'android'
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
