import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { nativeCli } from '../../../vx/tools/native-kit/exact3-runtime.mjs'
import { setupCli } from './setup-cli.mjs'

const fixture = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-cli-pin-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const scope = join(root, 'node_modules/@vx-cli')
  mkdirSync(scope, { recursive: true })
  return { root, scope, dir: join(scope, 'native') }
}

const prepare = (tmp, stage) => {
  const write = (file, obj) =>
    writeFileSync(join(stage, file), JSON.stringify(obj))
  write('package.json', { name: '@vx-cli/native', version: nativeCli })
  const entry = { factory: 'generator.cjs', schema: 'schema.json' }
  write('generators.json', {
    generators: { application: entry, register: entry, migrate: entry }
  })
  write('generator.cjs', {})
  write('schema.json', {})
}

test('bootstrap installs once and preserves modified CLI files', t => {
  const { root, scope, dir } = fixture(t)
  const first = setupCli(root, prepare)
  assert.match(first, /^[a-f0-9]{40}$/)
  assert.equal(setupCli(root, prepare), first)
  const file = join(dir, 'generator.cjs')
  writeFileSync(file, 'local')
  assert.throws(() => setupCli(root, prepare), /left untouched/)
  assert.equal(readFileSync(file, 'utf8'), 'local')
  assert.deepEqual(readdirSync(scope), ['native'])
})

test('bootstrap leaves no partial package or overwritten developer link', t => {
  const { root, scope, dir } = fixture(t)
  assert.throws(
    () =>
      setupCli(root, (tmp, stage) => {
        prepare(tmp, stage)
        rmSync(join(stage, 'schema.json'))
      }),
    /schema.json/
  )
  assert.deepEqual(readdirSync(scope), [])
  symlinkSync(root, dir, 'junction')
  assert.throws(() => setupCli(root, prepare), /link left untouched/)
  assert.deepEqual(readdirSync(scope), ['native'])
})
