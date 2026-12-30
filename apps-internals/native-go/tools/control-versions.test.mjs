import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

import { controlFiles, stageControls } from './previews.mjs'

const library = resolve(import.meta.dirname, '../../../packages/vx/native')
const path = join(library, 'package.json')
const control = createRequire(path)
test('the default controls include the Exact 3 native and browser styles', () => {
  assert.equal(
    control.resolve('@vx/native'),
    join(library, 'exact3/index.contract')
  )
  assert.equal(
    control.resolve('@vx/native/exact2'),
    join(library, 'index.contract')
  )
  const pkg = JSON.parse(readFileSync(path, 'utf8'))
  assert.deepEqual(pkg.files, [
    'exact3/index.contract',
    'exact3/controls.contract',
    'exact3/controls.web.contract',
    'index.contract'
  ])
  for (const target of ['mac', 'web'])
    assert.match(
      pkg.scripts['test-' + target],
      /notes-native\/exact3\/run\.mjs /
    )
})
test('the rollback worker only stages Exact 2 controls for both historical import forms', t => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'vx-controls-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const view = join(dir, 'app.contract')
  for (const suffix of ['', '/exact2']) {
    writeFileSync(view, 'use PrimaryAction from "@vx/native' + suffix + '"\n')
    assert.deepEqual(controlFiles(dir), [path, join(library, 'index.contract')])
  }
  writeFileSync(view, 'use PrimaryAction from "@vx/native/other"\n')
  assert.deepEqual(controlFiles(dir), [])
  stageControls(dir)
  const legacy = createRequire(join(dir, 'package.json'))
  const file = legacy.resolve('@vx/native/exact2')
  assert.equal(file, legacy.resolve('@vx/native'))
  assert.deepEqual(
    readFileSync(file),
    readFileSync(control.resolve('@vx/native/exact2'))
  )
  assert.deepEqual(readdirSync(join(dir, 'node_modules/@vx/native')).sort(), [
    'index.contract',
    'package.json'
  ])
})
