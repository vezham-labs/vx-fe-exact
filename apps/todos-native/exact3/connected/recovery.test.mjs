import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { verifyTodoLaunches } from '../../../../vx/tools/release/exact3-probes.mjs'
import { confirmRecovery } from './recovery.mjs'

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
  return { db, operations, mac, queued, verify }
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
  assert.equal(verifyTodoLaunches(rows), 147)
  assert.equal(verifyTodoLaunches(rows.slice(0, -2), { archived: true }), 133)
  for (const bad of [
    [],
    rows.slice(1),
    rows.with(0, { ...rows[0], steps: 4 }).with(1, { ...rows[1], steps: 4 }),
    rows.slice(0, -2),
    rows.toReversed(),
    [...rows, rows[0]],
    rows.with(5, { ...rows[5], steps: 0 }),
    rows.with(-1, { ...rows.at(-1), signed: false })
  ]) {
    assert.throws(() => verifyTodoLaunches(bad))
  }
})
