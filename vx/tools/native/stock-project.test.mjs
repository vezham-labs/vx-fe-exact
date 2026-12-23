import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { linkNotesLibrary } from './stock-project.mjs'

const prepare = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-notes-input-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const app = join(root, 'apps/notes-native')
  const library = join(root, 'packages/vx/native')
  mkdirSync(app, { recursive: true })
  mkdirSync(library, { recursive: true })
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({ dependencies: { '@vx/native': 'workspace:*' } })
  )
  writeFileSync(
    join(library, 'package.json'),
    JSON.stringify({ name: '@vx/native' })
  )
  writeFileSync(join(library, 'index.contract'), '')
  return { root, app, library, target: join(app, 'node_modules/@vx/native') }
}
test('an empty runner resolves the tracked Notes library without installing frontend dependencies', t => {
  const { root, target, library } = prepare(t)
  linkNotesLibrary(root)
  linkNotesLibrary(root)
  assert.equal(realpathSync(target), realpathSync(library))
})
test('an unrelated package cannot be used or replaced as the Notes library', t => {
  const { root, app, target } = prepare(t)
  mkdirSync(join(app, 'node_modules/@vx'), { recursive: true })
  symlinkSync(app, target, 'dir')
  assert.throws(() => linkNotesLibrary(root))
  assert.equal(realpathSync(target), realpathSync(app))
})
