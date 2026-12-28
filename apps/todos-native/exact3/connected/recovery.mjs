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
    assert.equal(log.length, 101)
    assert.equal(receipts.size, 101)
    assert.equal(rows.size, 101)
    for (const [n, edit] of queued.entries()) {
      const { operation_id, base_version, ...fields } = edit
      const mine = n < 68 ? web : mac
      assert.equal(base_version, 0)
      assert.equal(log[n].cursor, n + 1)
      const saved = JSON.parse(log[n].body)
      const { server_created_at, ...actual } = saved
      assert(Number.isFinite(Date.parse(server_created_at)))
      assert.deepEqual(actual, fields)
      assert.deepEqual(rows.get(edit.resource_id), saved)
      assert.deepEqual(
        receipts.get(mine.scope.accountId + ':' + operation_id),
        saved
      )
      assert.equal(mine.rows[edit.resource_id].operationId, operation_id)
      for (const state of [web, mac])
        assert.deepEqual(state.rows[edit.resource_id].row, saved)
    }
  } finally {
    db.close()
  }
}
