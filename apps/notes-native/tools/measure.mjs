import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { bake, control, id, session } from './mac-host.mjs'

const body = 'A synthetic meeting note for the release pilot. '.repeat(6)
const edit = ' measure editor input time '
const p95 = values =>
  Math.round(values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1])

const seed = (path, count) => {
  const db = new DatabaseSync(path)
  try {
    const items = Array.from({ length: count }, (_, i) => ({
      id: i + 1,
      version: i + 1,
      title: 'Workshop ' + (i + 1),
      body,
      folder: 'Project ' + (i % 10),
      pinned: false,
      trashed: false
    }))
    db.exec(
      'CREATE TABLE notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL)'
    )
    db.prepare('INSERT INTO notebook (id,body) VALUES (1,?)').run(
      JSON.stringify({ revision: count, items })
    )
  } finally {
    db.close()
  }
}
const verify = (path, count) => {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const saved = JSON.parse(
      db.prepare('SELECT body FROM notebook WHERE id = 1').get().body
    )
    assert.equal(saved.revision, count + 1)
    assert.equal(saved.items.length, count)
    const edited = saved.items.find(n => n.id === 1)
    assert(edited, 'Missing edited note after reopening the notebook')
    assert.equal(edited.body, body + edit)
  } finally {
    db.close()
  }
}

const exercise = async (count, ask, start) => {
  const tree = async () => (await ask({ op: 'tree' })).nodes
  const settle = async () =>
    assert.equal((await ask({ op: 'clock', data: true })).settled, true)
  assert.equal((await ask()).ready, true)
  await settle()
  const readyMs = Math.round(performance.now() - start)
  const first = await tree()
  assert.equal(control(first, 'count').props.text, count + ' notes')
  const id = control(first, 'note-list').id
  const layout = async () =>
    (await ask({ op: 'layout' })).nodes.find(n => n.id === id)
  const initial = await layout()
  assert.equal(initial.sy, 0)
  assert(initial.ry > 0)
  const wheel = []
  const input = []
  const mounted = nodes =>
    nodes.filter(n => n.props?.testId?.startsWith('edit-')).length
  const initialRows = mounted(first)
  assert(initialRows > 0 && initialRows < count, 'Expected a window of rows')
  control(first, 'edit-' + count)
  const scroll = async distance => {
    const before = performance.now()
    const moved = await ask({ op: 'tap', id, wheel: [0, distance] })
    wheel.push(performance.now() - before)
    assert.equal(moved.inputPath, 'NSApplication.sendEvent')
    assert.equal(moved.tapped, id)
    assert.deepEqual(moved.wheel, [0, distance])
    return moved.wheel[1]
  }
  // vx-bot/NOTE: Wait for each AppKit acknowledgement before advancing the scroll distance.
  const jump = Math.ceil(initial.ry / 20)
  let remaining = initial.ry
  while (remaining > 0) remaining -= await scroll(jump)
  // vx-bot/NOTE: The final jump covers any change in estimated heights.
  await scroll(Math.ceil(initial.ry))
  const end = await layout()
  assert(
    Math.abs(end.scrollGeometry.presented.sy - end.ry) < 1,
    'Did not reach the end'
  )
  const last = await tree()
  assert(mounted(last) < count)
  await ask({ op: 'tap', id: control(last, 'edit-1').id })
  const editor = await tree()
  const field = control(editor, 'body')
  assert.equal(field.props.value, body)
  let text = body
  for (const char of edit) {
    text += char
    const before = performance.now()
    await ask({ op: 'type', id: field.id, text })
    input.push(performance.now() - before)
  }
  assert.equal(control(await tree(), 'body').props.value, text)
  const before = performance.now()
  await ask({ op: 'tap', id: control(editor, 'save').id })
  await settle()
  const saveMs = Math.round(performance.now() - before)
  return {
    count,
    readyMs,
    initialRows,
    finalRows: mounted(last),
    wheelP95Ms: p95(wheel),
    inputP95Ms: p95(input),
    saveMs
  }
}

const measure = async (root, plan, count) => {
  const home = mkdtempSync(join(root, 'home-'))
  const data = join(home, 'Library/Caches/exact', id, 'agent/bench/data')
  mkdirSync(data, { recursive: true })
  const file = join(data, 'notes.db')
  seed(file, count)
  const result = await session(home, plan, (ask, start) =>
    exercise(count, ask, start)
  )
  verify(file, count)
  return result
}

const root = mkdtempSync(join(tmpdir(), 'vx-notes-mac-'))
try {
  const plan = bake(root)
  for (const count of [100, 1000, 1000, 1000])
    console.log(JSON.stringify(await measure(root, plan, count)))
} finally {
  rmSync(root, { recursive: true, force: true })
}
