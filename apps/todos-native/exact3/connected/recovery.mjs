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

// vx-bot/NOTE: Count only executed, successful AppKit probes. Require both paths through restore and a second restart.
export const verifyLaunches = launches => {
  const flows = [
    [
      'upgraded',
      'lost',
      'retry',
      'complete',
      'upload',
      'delete-stale',
      'conflict',
      'keep-shared',
      'save-offline',
      'offline-restart',
      'resume',
      'restart'
    ],
    [
      'north-offline',
      'switch',
      'south',
      'denied-403',
      'denied-401',
      'deadline',
      'unconfirmed',
      'locked',
      'resume',
      'restart',
      'browser-resume',
      'browser-restart'
    ]
  ]
  const expected = flows.flatMap((flow, i) =>
    flow.map(label => ({ signed: i === 1, label }))
  )
  assert.deepEqual(
    launches.map(({ signed, label }) => ({ signed, label })),
    expected
  )
  return launches.reduce((sum, { steps }) => {
    assert(Number.isInteger(steps) && steps > 0)
    return sum + steps
  }, 0)
}
