import assert from 'node:assert/strict'
import { renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { location, registration } from './catalog.mjs'
import { home, json, pin } from './previews.mjs'

const key = process.env.VX_NATIVE_PRODUCT
const { VX_NATIVE_CATEGORY: category, VX_NATIVE_DIRECTORY: directory } =
  process.env
const root = resolve(home, '../..')
const { path } = location(key, category, directory)
const file = join(root, path, 'package.json')
const pkg = json(file)
const next = registration(root, pin, key, category, directory)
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
