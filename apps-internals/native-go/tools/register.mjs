import assert from 'node:assert/strict'
import {
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { fields, isProduct, register } from './catalog.mjs'
import { home, json, pin } from './previews.mjs'

const key = process.env.VX_NATIVE_PRODUCT
assert(isProduct(key), 'Supply VX_NATIVE_PRODUCT as a product slug, e.g. crm')
const dir = resolve(home, '../../apps', key + '-native')
const file = join(dir, 'package.json')
assert.equal(realpathSync(file), file)
assert(
  readFileSync(join(dir, 'exact.mjs'), 'utf8').includes(
    'const commit = "' + pin + '";'
  ),
  'Exact revision mismatch'
)
const inputs = fields(key, dir)
for (const relative of Object.values(inputs)) {
  const path = resolve(dir, relative)
  assert.equal(realpathSync(path), path)
}
const pkg = json(file)
const next = register(pkg, key)
if (!isDeepStrictEqual(pkg, next)) {
  const temp = file + '.native-go.' + process.pid
  writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' })
  try {
    assert.deepEqual(json(file), pkg)
    renameSync(temp, file)
  } catch (error) {
    unlinkSync(temp)
    throw error
  }
}
console.log(
  'Registered',
  pkg.name,
  'for Native Go. Review the Nx targets and commit package.json.'
)
