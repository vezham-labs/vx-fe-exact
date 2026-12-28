import assert from 'node:assert/strict'
import {
  constants,
  copyFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import {
  notebookIdentity,
  rehearseNotes
} from '../../../../apps/notes-native/exact3/mobile-session.mjs'
import {
  migrate,
  readDatabase
} from '../../../../apps/todos-native/exact3/connected/migrate.mjs'

const sql = (file, action) => {
  const db = new DatabaseSync(file)
  try {
    return action(db)
  } finally {
    db.close()
  }
}
const saved = result => assert.equal(result.saved, true, result.message)

const workspace = async ({ dir, session, todos, accounts }) => {
  const file = join(dir, 'todos.sqlite')
  const key = JSON.stringify(['alice', 'north'])
  const snapshot = () =>
    JSON.parse(readDatabase(file).entries.find(e => e.id === key).body)
  const login = async (user = 'alice', space = 'north') => {
    assert((await todos.localTasks()).choose)
    saved(await todos.chooseProfile(user, space))
    const data = await todos.localTasks()
    assert.match(data.epoch, /^[a-f0-9-]{36}$/)
    return data
  }
  const title = 'Offline 🐘'
  let epoch, operation
  await session(async call => {
    const first = await login()
    epoch = first.epoch
    assert.equal(first.items.length, 0)
    await assert.rejects(
      call('lookup', { epoch, key: JSON.stringify(['bob', 'north']) }),
      /Provider lookup/
    )
    await assert.rejects(
      call('exchange', {
        epoch,
        body: '',
        path: '/api/v1/workspaces/south/changes?after=0'
      }),
      /Provider exchange/
    )
    await assert.rejects(
      call('exchange', {
        epoch,
        body: '',
        path: '/api/v1/workspaces/north/changes?after=0&extra=1'
      }),
      /Provider exchange/
    )
    accounts.online(false)
    saved(await todos.addTask(epoch, '  ' + title + '  '))
    assert.equal((await todos.syncTasks(epoch)).saved, false)
    accounts.online(true)
    const before = snapshot()
    assert.equal(before.queue.length, 1)
    operation = before.queue[0].operation_id
    assert.equal(before.queue[0].title, title)
    const prior = await call('lookup', { key, epoch })
    assert.equal(
      await call('commit', { key, epoch, previous: 'stale', next: prior }),
      false
    )
    const wrong = JSON.stringify({
      ...before,
      scope: { accountId: 'bob', workspaceId: 'north' }
    })
    await assert.rejects(
      call('commit', { key, epoch, previous: prior, next: wrong }),
      /Provider commit/
    )
    assert.equal(await call('lookup', { key, epoch }), prior)
    accounts.dropNext()
    assert.equal((await todos.syncTasks(epoch)).saved, false)
    assert.deepEqual(accounts.operations, [operation])
    assert.equal(snapshot().queue[0].operation_id, operation)
  })
  const original = readFileSync(file)
  const legacy = join(dir, 'legacy.sqlite')
  const copy = join(dir, 'upgrade.sqlite')
  const rollback = migrate(file, legacy, 'rollback')
  assert.equal(rollback.version, 1)
  const upgraded = migrate(legacy, copy, 'upgrade')
  assert.deepEqual(upgraded.entries, rollback.entries)
  assert.deepEqual(original, readFileSync(file))
  renameSync(file, join(dir, 'before.sqlite'))
  renameSync(copy, file)
  console.log(
    'PASS Todo commit guards, offline queue, lost acknowledgement and SQLite rollback'
  )
  await session(async call => {
    const bob = await login('bob')
    assert.equal(bob.queued, 0)
    assert.equal(bob.items.length, 0)
    await assert.rejects(call('lookup', { key, epoch }), /Provider lookup/)
    saved(await todos.syncTasks(bob.epoch))
    assert.equal((await todos.localTasks()).items[0].title, title)
    assert.deepEqual(accounts.operations, [operation])
    saved(await todos.leaveProfile(bob.epoch, false))
    const south = await login('alice', 'south')
    assert.equal(south.items.length, 0)
    saved(await todos.leaveProfile(south.epoch, false))
    const alice = await login()
    assert.notEqual(alice.epoch, epoch)
    assert.equal(alice.queued, 1)
    saved(await todos.syncTasks(alice.epoch))
    assert.deepEqual(accounts.operations, [operation, operation])
    const after = await todos.localTasks()
    assert.equal(after.cursor, 1)
    assert.equal(after.queued, 0)
    assert.equal(after.items.length, 1)
    const [task] = after.items
    saved(
      await todos.changeTask(
        alice.epoch,
        task.id,
        task.version,
        task.operation,
        true,
        false
      )
    )
    assert.equal((await todos.localTasks()).remaining, 0)
    accounts.revoke('alice', 403)
    assert.equal(
      (await todos.syncTasks(alice.epoch)).message,
      'Workspace access removed.'
    )
    assert((await todos.localTasks()).choose)
    assert.equal(snapshot().queue.length, 1)
    await assert.rejects(
      call('stamp', { epoch: alice.epoch }),
      /Provider stamp/
    )
    const resumed = await login()
    saved(await todos.syncTasks(resumed.epoch))
    assert.equal((await todos.localTasks()).cursor, 2)
    assert.equal(snapshot().queue.length, 0)
    saved(await todos.leaveProfile(resumed.epoch, false))
    const confirm = await login('bob')
    saved(await todos.syncTasks(confirm.epoch))
    assert.equal((await todos.localTasks()).items[0].done, true)
    for (const row of readDatabase(file).entries)
      assert.doesNotMatch(row.body, /"epoch"|"ticket"|[0-9a-f]{64}/)
  })
  console.log(
    'PASS TypeScript and Go owner-only replay, two identities, workspace isolation and revocation'
  )
  const intact = readFileSync(file)
  const assertDamaged = async () => {
    const before = readFileSync(file)
    await session(async call => {
      const epoch = await call('enter', {
        account: 'alice',
        workspace: 'north'
      })
      await assert.rejects(call('lookup', { key, epoch }), /Provider lookup/)
    })
    assert.deepEqual(readFileSync(file), before)
  }
  sql(file, db => db.exec('CREATE TABLE foreign_data(value TEXT)'))
  await assertDamaged()
  writeFileSync(file, intact)
  sql(file, db => db.exec('PRAGMA application_id=0'))
  await assertDamaged()
  writeFileSync(file, intact)
  sql(file, db => db.exec('PRAGMA user_version=99'))
  await assertDamaged()
  console.log(
    'PASS provider rejected foreign tables, wrong application ID and future schema without modifying them'
  )
}

const notebook = async ({ dir, session, notes }) => {
  const file = join(dir, 'notes.sqlite')
  const book = JSON.stringify({ revision: 0, items: [] })
  sql(file, db => {
    db.exec('CREATE TABLE notebook(id INTEGER PRIMARY KEY,body TEXT NOT NULL)')
    db.prepare('INSERT INTO notebook VALUES(1,?)').run(book)
  })
  const version = () =>
    sql(file, db => db.prepare('PRAGMA user_version').get().user_version)
  const board = () => notes.readNotes('', 'all')
  await session(async call => {
    assert.equal((await board()).available, true)
    assert.equal(version(), 0)
    await assert.rejects(
      call('writeBook', { previous: book, next: '{}' }),
      /Provider writeBook/
    )
    assert.equal(version(), 0)
    assert.equal(await call('readBook'), book)
    saved(await notes.saveNote(0, 0, 'Travel', 'Boarding pass', 'Trip'))
    assert.equal(version(), 1)
    assert.equal(await call('writeBook', { previous: book, next: book }), false)
    assert.equal((await board()).items[0].title, 'Travel')
  })
  sql(file, db => {
    const row = db.prepare('SELECT body FROM notebook').get()
    const saved = JSON.parse(row.body)
    saved.revision++
    saved.items[0].version = saved.revision
    saved.items[0].body = 'Follow-up 🐘'
    db.prepare('UPDATE notebook SET body=? WHERE id=1').run(
      JSON.stringify(saved)
    )
    assert.equal(
      db.prepare('SELECT revision FROM notebook').get().revision,
      saved.revision
    )
  })
  await session(async () => {
    const [note] = (await board()).items
    assert.equal(note.body, 'Follow-up 🐘')
    saved(await notes.changeNote(note.id, note.version, 'trash'))
    assert.equal((await board()).items.length, 0)
    const [trash] = (await notes.readNotes('', 'trash')).items
    saved(await notes.changeNote(trash.id, trash.version, 'restore'))
    assert.equal((await board()).items[0].body, note.body)
  })
  sql(file, db => db.exec('PRAGMA user_version=3'))
  const original = readFileSync(file)
  await session(async () => assert.equal((await board()).available, false))
  assert.deepEqual(readFileSync(file), original)
  console.log(
    'PASS Notes atomic upgrade, stale edit refusal, legacy write, trash, restore and future schema'
  )
}

const notebookTransfer = async ({ dir, session, notes }) => {
  const file = join(dir, 'notes.sqlite')
  const exchange = join(dir, 'notes-exports')
  mkdirSync(exchange)
  // vx-bot/NOTE: Each session ends before the closed database moves. Keep the earlier incompatible fixture separate.
  notebookIdentity(file)
  renameSync(file, join(dir, 'previous-notes.sqlite'))
  await rehearseNotes(
    exchange,
    async ({ source, output, name, title, body }) => {
      copyFileSync(source, file, constants.COPYFILE_EXCL)
      await session(async () => {
        const group =
          name === 'restored' ? 'trash' : name === 'trashed' ? 'pinned' : 'all'
        const view = await notes.readNotes('', group)
        if (name === 'refused') {
          assert.equal(view.available, false)
          assert.deepEqual(view.items, [])
          return
        }
        assert.equal(view.available, true)
        assert.equal(view.items.length, 1)
        const [note] = view.items
        assert.equal(note.title, title)
        if (name === 'opened') assert.equal(note.body, 'Original')
        else if (name === 'edited')
          saved(
            await notes.saveNote(
              note.id,
              note.version,
              title,
              body,
              note.folder
            )
          )
        else {
          assert.equal(note.body, body)
          assert.equal(note.pinned, true)
          saved(
            await notes.changeNote(
              note.id,
              note.version,
              name === 'trashed' ? 'trash' : 'restore'
            )
          )
        }
      })
      notebookIdentity(file)
      renameSync(file, output)
    }
  )
  console.log('PASS Notes five closed exports across fresh provider sessions')
}

export const exercise = async fixtures => {
  await workspace(fixtures)
  await notebook(fixtures)
  await notebookTransfer(fixtures)
}
