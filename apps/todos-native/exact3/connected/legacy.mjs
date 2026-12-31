import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { macSession } from '../../../../vx/tools/native-kit/connected-mac.mjs'
import { recoverInterrupted } from './interrupted.mjs'
import { migrate, readDatabase, validate } from './migrate.mjs'

export const checkPrivateView = (entries, tree) => {
  const titles = new Set()
  for (const entry of entries) {
    const { queue, rows } = validate(entry)
    for (const edit of queue) titles.add(edit.title)
    for (const { row } of Object.values(rows)) titles.add(row.title)
  }
  assert(titles.size > 0, 'Rollback did not exercise any private tasks')
  const hidden = new RegExp(
    [...titles]
      .map(title => RegExp.escape(JSON.stringify(title).slice(1, -1)))
      .join('|'),
    'u'
  )
  const visible = JSON.stringify(tree)
  assert(!hidden.test(visible), 'Private task in restored view')
}

export const legacyMac = async (folder, source, privateRows = false) => {
  const app = realpathSync(process.env.TODO_RESTORE_MAC)
  execFileSync('codesign', ['--verify', '--deep', '--strict', app])
  const receipt = JSON.parse(
    readFileSync(join(app, 'Contents/Resources/receipt.json'))
  )
  const id = 'app.vezham.todos.lab'
  assert.equal(receipt.app.id, id)
  assert.equal(receipt.platform, 'macos')
  assert.equal(receipt.build.trust, 'development')
  const name = source ? 'restore' : 'original'
  const data = join(folder, 'Library/Caches/exact', id, 'agent', name, 'data')
  const database = join(data, 'connected.db')
  if (source) {
    mkdirSync(data, { recursive: true })
    if (privateRows) recoverInterrupted(source, database, 'rollback')
    else migrate(source, database, 'rollback')
  }
  const client = await macSession({
    app,
    folder,
    name,
    first: !source,
    seed: source ? 82 : 31
  })
  try {
    const before = await client.read()
    if (privateRows) {
      assert.equal(before.pending, 0)
      assert.equal(before.items.length, 0)
      assert.equal(before.cursor, 0)
      assert.equal(before.remaining, 0)
      assert.equal(before.conflicts, 0)
      if ('reviews' in before) assert.deepEqual(before.reviews, [])
      checkPrivateView(readDatabase(database).entries, await client.tree())
      return database
    }
    assert.equal(before.pending, source ? 1 : 0, before.message)
    const text = source ? 'After rollback' : 'Native draft'
    if (source) assert(before.items.some(item => item.title === 'Offline edit'))
    await client.act('new-todo', { op: 'type', text })
    const state = await client.act('add')
    assert.equal(state.pending, source ? 2 : 1, state.message)
    assert(state.items.some(item => item.title === text))
  } finally {
    await client.close()
  }
  const { version, entries } = readDatabase(database)
  assert.equal(entries.length, 1)
  console.log('PASS cached Mac client', name, 'schema', version)
  return database
}
