import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { sessionNotes, sources, stage } from './exact3/source.mjs'

test('Exact 3 stages two isolated previews with a single grant-free Mac shell', t => {
  const parent = mkdtempSync(join(tmpdir(), 'vx-preview-'))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const todos = sources('todos')
  const notes = sources('notes')
  assert.equal(todos['app.json'], notes['app.json'])
  const config = JSON.parse(todos['app.json'])
  assert.deepEqual(Object.keys(config).sort(), ['app', 'host', 'name'])
  assert.equal(config.app.id, 'app.vezham.native.go.exact3')
  assert.deepEqual(Object.keys(config.host), ['macos'])
  for (const [product, files] of Object.entries({ todos, notes })) {
    const dir = join(parent, product)
    stage(dir, files)
    assert.throws(() => stage(dir, files), /EEXIST/)
    assert.deepEqual(readdirSync(dir).sort(), Object.keys(files).sort())
    const core = join(
      import.meta.dirname,
      '../../../packages/vx/products',
      product,
      'src/index.ts'
    )
    assert.equal(
      files[product === 'todos' ? 'todo-core.ts' : 'notes.ts'],
      readFileSync(core, 'utf8')
    )
    assert.doesNotMatch(files['app.ts'], /local\/|@vx\/|readBook|writeBook/)
  }
  assert.match(notes['app.contract'], /readNotes\(notebook, query, group\)/)
  assert.match(notes['app.contract'], /notebook = match changed/)
  assert.match(notes['app.contract'], /notebook = match saved/)
  assert.doesNotMatch(notes['app.contract'], /refreshes library/)
})

test('Exact 3 refuses unknown projects, path traversal and changed snapshot wiring', t => {
  const parent = mkdtempSync(join(tmpdir(), 'vx-refuse-'))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  for (const name of ['../todos', 'inventory', 'constructor', 'notes-native']) {
    assert.throws(() => sources(name), /Unknown Exact 3 preview/)
  }
  assert.throws(() => stage(join(parent, 'files'), { '../test.ts': 'invalid' }))
  assert.throws(
    () => sessionNotes(sources('notes')['app.contract']),
    /Unexpected preview source/
  )
})
