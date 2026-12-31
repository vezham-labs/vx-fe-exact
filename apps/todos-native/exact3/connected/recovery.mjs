import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { validate } from './migrate.mjs'

export const snapshot = (entries, accountId) => {
  assert.equal(entries.length, 1)
  const row = validate(entries[0])
  assert.deepEqual(row.scope, { accountId, workspaceId: 'north' })
  assert.deepEqual(row.blocked, {})
  return row
}

export const confirmRecovery = (folder, operations, queued, web, mac) => {
  assert.equal(queued.length, 101)
  const ids = queued.map(task => task.operation_id)
  assert.equal(new Set(ids).size, 101)
  assert.equal(new Set(queued.map(task => task.resource_id)).size, 101)
  assert.deepEqual(operations, ids)
  for (const state of [web, mac]) {
    assert.equal(state.cursor, 101)
    assert.deepEqual(state.queue, [])
    assert.equal(Object.keys(state.rows).length, 101)
  }
  const creations = queued.map((edit, index) => ({
    edit,
    owner: index < 68 ? web : mac
  }))
  confirmCreations(folder, creations)
  for (const { edit, owner } of creations)
    for (const state of [web, mac])
      assert.deepEqual(
        state.rows[edit.resource_id].row,
        owner.rows[edit.resource_id].row
      )
}

// vx-bot/NOTE: Compare the client snapshots with the Go service's ordered changes, stored rows and account-specific receipts.
export const confirmCreations = (folder, creations) => {
  assert(creations.length > 0)
  const db = new DatabaseSync(
    join(folder, 'go.sqlite.workspaces/north.sqlite'),
    { readOnly: true }
  )
  try {
    const log = db
      .prepare('SELECT cursor,body FROM changes ORDER BY cursor')
      .all()
    const receipts = new Map(
      db
        .prepare('SELECT id,body FROM operations')
        .all()
        .map(({ id, body }) => [id, JSON.parse(body)])
    )
    const rows = new Map(
      db
        .prepare('SELECT id,body FROM todos')
        .all()
        .map(({ id, body }) => [id, JSON.parse(body)])
    )
    assert.equal(log.length, creations.length)
    assert.equal(receipts.size, creations.length)
    assert.equal(rows.size, creations.length)
    for (const [n, { edit, owner }] of creations.entries()) {
      const { operation_id, base_version, ...fields } = edit
      assert.equal(owner.scope.workspaceId, 'north')
      assert.equal(base_version, 0)
      assert.equal(log[n].cursor, n + 1)
      const saved = JSON.parse(log[n].body)
      const { server_created_at, ...actual } = saved
      assert(Number.isFinite(Date.parse(server_created_at)))
      assert.deepEqual(actual, fields)
      assert.deepEqual(rows.get(edit.resource_id), saved)
      assert.deepEqual(
        receipts.get(owner.scope.accountId + ':' + operation_id),
        saved
      )
      assert.equal(owner.rows[edit.resource_id].operationId, operation_id)
      assert.deepEqual(owner.rows[edit.resource_id].row, saved)
    }
  } finally {
    db.close()
  }
}

// vx-bot/NOTE: Check the change feed and the owner's receipts independently of
// both client snapshots, including the commit whose reply never reached the Mac.
export const confirmTail = (folder, pending, client, applied) => {
  const { queue, cursor, rows, scope } = pending
  assert.equal(queue.length, 2)
  assert(applied === 1 || applied === 2)
  const [toggle, remove] = queue
  const id = toggle.resource_id
  assert.equal(remove.resource_id, id)
  assert.notEqual(toggle.operation_id, remove.operation_id)
  assert.equal(client.scope.workspaceId, 'north')
  assert.deepEqual(scope, { accountId: 'bob', workspaceId: 'north' })
  assert.equal(client.cursor, cursor + applied)
  assert.deepEqual(client.queue, [])
  const original = rows[id].row
  const db = new DatabaseSync(
    join(folder, 'go.sqlite.workspaces/north.sqlite'),
    { readOnly: true }
  )
  try {
    const counts = db
      .prepare(
        'SELECT (SELECT COUNT(*) FROM operations) AS receipts, (SELECT COUNT(*) FROM changes) AS events, (SELECT COUNT(*) FROM todos) AS tasks'
      )
      .get()
    assert.equal(counts.receipts, cursor + applied)
    assert.equal(counts.events, cursor + applied)
    assert.equal(counts.tasks, cursor)
    const change = db.prepare('SELECT body FROM changes WHERE cursor=?')
    const receipt = db.prepare('SELECT body FROM operations WHERE id=?')
    const expected = Object.fromEntries(
      Object.entries(rows).map(([key, entry]) => [key, entry.row])
    )
    for (const [i, edit] of queue.entries()) {
      const { operation_id, base_version, ...fields } = edit
      const stored = receipt.get(scope.accountId + ':' + operation_id)
      if (i >= applied) {
        assert.equal(stored, undefined)
        continue
      }
      assert.equal(base_version, original.version + i)
      const saved = {
        ...original,
        done: true,
        deleted: i === 1,
        version: base_version + 1
      }
      assert.deepEqual(
        { ...fields, server_created_at: original.server_created_at },
        saved
      )
      assert.deepEqual(JSON.parse(change.get(cursor + i + 1).body), saved)
      assert.deepEqual(JSON.parse(stored.body), saved)
      expected[id] = saved
    }
    assert.deepEqual(
      JSON.parse(db.prepare('SELECT body FROM todos WHERE id=?').get(id).body),
      expected[id]
    )
    assert.equal(Object.keys(client.rows).length, cursor)
    for (const [key, row] of Object.entries(expected))
      assert.deepEqual(client.rows[key].row, row)
    if (client.scope.accountId === scope.accountId)
      assert.equal(client.rows[id].operationId, queue[applied - 1].operation_id)
    return { receipts: counts.receipts, changes: counts.events }
  } finally {
    db.close()
  }
}
