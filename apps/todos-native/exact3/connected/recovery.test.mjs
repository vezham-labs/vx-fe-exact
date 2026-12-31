import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { verifyTodoLaunches } from '../../../../vx/tools/native-kit/exact3-probes.mjs'
import { confirmRecovery, confirmTail } from './recovery.mjs'

const fixture = t => {
  const folder = mkdtempSync(join(tmpdir(), 'vx-recovery-'))
  const root = join(folder, 'go.sqlite.workspaces')
  mkdirSync(root)
  const db = new DatabaseSync(join(root, 'north.sqlite'))
  t.after(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const client = accountId => ({
    scope: { accountId, workspaceId: 'north' },
    cursor: 101,
    queue: [],
    rows: {}
  })
  const web = client('alice')
  const mac = client('bob')
  const queued = []
  const operations = []
  db.exec(
    'CREATE TABLE todos(id TEXT PRIMARY KEY,body TEXT); CREATE TABLE operations(id TEXT PRIMARY KEY,body TEXT); CREATE TABLE changes(cursor INTEGER PRIMARY KEY,body TEXT); BEGIN'
  )
  const save = db.prepare('INSERT INTO todos VALUES(?,?)')
  const receipt = db.prepare('INSERT INTO operations VALUES(?,?)')
  const change = db.prepare('INSERT INTO changes VALUES(?,?)')
  for (let i = 1; i <= 101; i++) {
    const title = 'Entry ' + i
    const id = randomUUID()
    const op = randomUUID()
    const row = {
      resource_id: id,
      title,
      client_created_at: '2026-01-01T00:00:00Z',
      done: false,
      deleted: false,
      version: 1
    }
    queued.push({ ...row, base_version: 0, operation_id: op })
    operations.push(op)
    const saved = { ...row, server_created_at: '2026-01-02T00:00:00Z' }
    const body = JSON.stringify(saved)
    const owner = i <= 68 ? web : mac
    for (const client of [web, mac]) client.rows[id] = { row: { ...saved } }
    owner.rows[id].operationId = op
    save.run(id, body)
    receipt.run(owner.scope.accountId + ':' + op, body)
    change.run(i, body)
  }
  db.exec('COMMIT')
  const verify = () => confirmRecovery(folder, operations, queued, web, mac)
  verify()
  return { folder, db, operations, mac, queued, verify }
}

test('reject the right task count with a different local edit', t => {
  const { mac, queued, verify } = fixture(t)
  mac.rows[queued[0].resource_id].row.title = 'Another title'
  assert.throws(verify, assert.AssertionError)
})
test('reject a receipt bound to the other account', t => {
  const { db, operations, verify } = fixture(t)
  const op = operations[68]
  db.prepare('UPDATE operations SET id=? WHERE id=?').run(
    'alice:' + op,
    'bob:' + op
  )
  assert.throws(verify, assert.AssertionError)
})
test('reject duplicate requests and extra writes even when the clients agree', t => {
  const { db, operations, verify } = fixture(t)
  operations.push(operations[0])
  assert.throws(verify, assert.AssertionError)
  operations.pop()
  db.exec('INSERT INTO changes SELECT 102,body FROM changes WHERE cursor=1')
  assert.throws(verify, assert.AssertionError)
})

test('require the anonymous and signed-in rollback probes in order', () => {
  const anonymous =
    'upgraded lost retry complete upload delete-stale conflict keep-shared save-offline offline-restart resume restart'
  const scoped =
    'north-offline switch south denied-403 denied-401 deadline unconfirmed locked resume restart browser-resume browser-restart'
  const sizes = [
    3, 5, 5, 4, 5, 4, 5, 4, 5, 5, 5, 5, 11, 12, 11, 7, 7, 6, 7, 3, 7, 7, 7, 7
  ]
  const rows = (anonymous + ' ' + scoped).split(' ').map((label, index) => ({
    label,
    signed: index >= 12,
    steps: sizes[index]
  }))
  assert.equal(verifyTodoLaunches(rows, 'handoff'), 147)
  assert.equal(verifyTodoLaunches(rows.slice(0, -2), 'original'), 133)
  const storage = [
    'foreign-table',
    'ordinary-scope',
    'trailing-data',
    'invalid-utf8'
  ].map(label => ({ label, signed: false, steps: 3 }))
  const previous = [...storage, ...rows]
  assert.equal(verifyTodoLaunches(previous, 'storage'), 159)
  assert.throws(() => verifyTodoLaunches(previous))
  const admission = previous.toSpliced(17, 0, {
    signed: true,
    label: 'invalid-proof',
    steps: 4
  })
  assert.equal(verifyTodoLaunches(admission, 'admission'), 163)
  assert.throws(() => verifyTodoLaunches(admission))
  const current = admission.toSpliced(4, 0, {
    signed: false,
    label: 'duplicate-operation',
    steps: 3
  })
  assert.equal(verifyTodoLaunches(current), 166)
  assert.throws(() => verifyTodoLaunches(current, 'admission'))
  assert.throws(() => verifyTodoLaunches(current, 'storage'))
  assert.throws(() => verifyTodoLaunches(rows))
  assert.throws(() => verifyTodoLaunches(current, 'handoff'))
  for (const bad of [
    [],
    current.slice(1),
    current
      .with(0, { ...current[0], steps: 4 })
      .with(1, { ...current[1], steps: 2 }),
    current.slice(0, -2),
    current.toReversed(),
    [...current, current[0]],
    current.with(5, { ...current[5], steps: 0 }),
    current.with(-1, { ...current.at(-1), signed: false })
  ]) {
    assert.throws(() => verifyTodoLaunches(bad))
  }
})

test('each release rehearsal needs a fresh private root and preserves occupied sites', async t => {
  const { connected } = await import('./run.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'vx-occupied-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const previous = join(dir, 'web', 'dist', 'index.html')
  mkdirSync(join(dir, 'web', 'dist'), { recursive: true })
  writeFileSync(previous, 'preserve')
  const run = async (target, releaseRoot) =>
    connected({ target, releaseRoot, releaseApp: join(dir, 'unused.app') })
  await Promise.all(
    ['connected-release', 'connected-measure-release'].map(async target => {
      await assert.rejects(run(target, undefined), /isolated directory/)
      await assert.rejects(
        run(target, 'relative'),
        /absolute release directory/
      )
      await assert.rejects(run(target, dir), { code: 'EEXIST' })
    })
  )
  assert.equal(readFileSync(previous, 'utf8'), 'preserve')
})

test('verify the lost completion separately from its queued deletion and retry', t => {
  const { folder, db, mac, queued } = fixture(t)
  const id = queued.at(-1).resource_id
  const { server_created_at, ...original } = mac.rows[id].row
  mac.queue = [false, true].map((deleted, i) => ({
    ...original,
    done: true,
    deleted,
    base_version: i + 1,
    version: i + 2,
    operation_id: randomUUID()
  }))
  const peer = structuredClone(mac)
  peer.scope.accountId = 'alice'
  peer.queue = []
  const verify = applied => confirmTail(folder, mac, peer, applied)
  const commit = edit => {
    const { operation_id, base_version, ...fields } = edit
    const row = { ...fields, server_created_at }
    assert.equal(base_version, peer.rows[id].row.version)
    const body = JSON.stringify(row)
    peer.rows[id] = { row }
    db.prepare('UPDATE todos SET body=? WHERE id=?').run(body, id)
    db.prepare('INSERT INTO changes VALUES(?,?)').run(++peer.cursor, body)
    db.prepare('INSERT INTO operations VALUES(?,?)').run(
      'bob:' + operation_id,
      body
    )
  }
  commit(mac.queue[0])
  verify(1)
  assert.throws(() => verify(2))
  commit(mac.queue[1])
  verify(2)
  const stale = structuredClone(peer)
  stale.rows[id].row.deleted = false
  assert.throws(() => confirmTail(folder, mac, stale, 2))
  const owner = structuredClone(peer)
  owner.scope = mac.scope
  assert.throws(() => confirmTail(folder, mac, owner, 2))
  const op = mac.queue[1].operation_id
  owner.rows[id].operationId = op
  confirmTail(folder, mac, owner, 2)
  db.prepare('UPDATE operations SET id=? WHERE id=?').run(
    'alice:' + op,
    'bob:' + op
  )
  assert.throws(() => verify(2))
  db.prepare('UPDATE operations SET id=? WHERE id=?').run(
    'bob:' + op,
    'alice:' + op
  )
  db.exec('INSERT INTO changes SELECT 104,body FROM changes WHERE cursor=103')
  assert.throws(() => verify(2))
})
