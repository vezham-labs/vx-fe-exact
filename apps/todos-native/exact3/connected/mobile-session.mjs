import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { emptySnapshot } from '../../../../packages/vx/products/todos/src/connected.ts'
import { startLab } from './lab.mjs'
import { migrate, validate, writeDatabase } from './migrate.mjs'
import { confirmCreations, snapshot } from './recovery.mjs'

const pending = (state, title) => {
  assert.deepEqual(state.rows, {})
  assert.deepEqual(state.blocked, {})
  assert.equal(state.cursor, 0)
  assert.equal(state.queue.length, 1)
  const [edit] = state.queue
  assert.equal(edit.title, title)
  assert.equal(edit.base_version, 0)
  assert.equal(edit.done, false)
  assert.equal(edit.deleted, false)
  return edit
}

const scopes = entries => {
  assert.equal(entries.length, 3)
  const read = (user, workspace) =>
    validate(entries.find(row => row.id === JSON.stringify([user, workspace])))
  return {
    alice: read('alice', 'north'),
    bob: read('bob', 'north'),
    south: read('alice', 'south')
  }
}

// vx-bot/NOTE: Only read disposable, closed exports. Each conversion publishes a fresh copy.
export const rehearse = async (lab, exchange, lines, send) => {
  const { accounts, network, port } = lab
  const path = name => join(exchange, name + '.sqlite')
  const rollback = name =>
    migrate(path(name), path(name + '-v1'), 'rollback').entries
  const suffix = randomBytes(5).toString('hex')
  const title = 'North ' + suffix
  const other = 'South ' + suffix
  writeDatabase(path('empty-v1'), [], 1)
  migrate(path('empty-v1'), path('seed'), 'upgrade')
  network.afterProof = broker => broker.online(false)
  const checkpoint = async (name, details = {}) => {
    send({ next: name, ...details })
    const { value, done } = await lines.next()
    if (done || value === 'quit') throw new Error('Session cancelled')
    assert.equal(value, name, 'Unexpected checkpoint')
  }
  await checkpoint('queued', { port, exchange, title, other })
  assert.equal(network.afterProof, undefined)
  assert(accounts.offlineWrites > 0, 'Expected an offline sync attempt')
  assert.deepEqual(accounts.operations, [])
  const queued = snapshot(rollback('queued'), 'alice')
  const edit = pending(queued, title)
  accounts.online(true)
  accounts.dropNext()
  await checkpoint('lost')
  const id = edit.operation_id
  assert.deepEqual(accounts.operations, [id])
  assert.equal(accounts.lostReplies, 1, 'Expected a lost acknowledgement')
  assert.deepEqual(snapshot(rollback('lost'), 'alice'), queued)
  const restored = migrate(path('lost-v1'), path('restored'), 'upgrade')
  assert.deepEqual(snapshot(restored.entries, 'alice'), queued)
  await checkpoint('peers')
  const peers = scopes(rollback('peers'))
  assert.deepEqual(accounts.operations, [id])
  assert.deepEqual(peers.alice, queued)
  const draft = pending(peers.south, other)
  assert.notEqual(draft.operation_id, id)
  assert.notEqual(draft.resource_id, edit.resource_id)
  assert.equal(peers.bob.cursor, 1)
  assert.deepEqual(peers.bob.queue, [])
  assert.deepEqual(peers.bob.blocked, {})
  assert.deepEqual(Object.keys(peers.bob.rows), [edit.resource_id])
  assert.equal(peers.bob.rows[edit.resource_id].row.title, title)
  await checkpoint('synced')
  const final = scopes(rollback('synced'))
  assert.deepEqual(accounts.operations, [id, id])
  assert.deepEqual(final.south, peers.south)
  assert.deepEqual(final.bob, peers.bob)
  assert.deepEqual(final.alice, {
    ...emptySnapshot(queued.scope),
    cursor: 1,
    rows: {
      [edit.resource_id]: {
        row: final.bob.rows[edit.resource_id].row,
        operationId: id
      }
    }
  })
  return { edit, owner: final.alice }
}

// vx-bot/NOTE: adb reverse preserves the emulator's HTTP Host. Bind the same loopback port on both sides.
export const mobileOptions = args => {
  if (!args.length) return { brokerPort: 0 }
  assert.deepEqual(args, ['--android'], 'Expected no arguments or --android')
  return { brokerPort: 48786 }
}

const session = async (input, send, options) => {
  const lines = input[Symbol.asyncIterator]()
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-private-api-')))
  try {
    const site = join(root, 'empty')
    mkdirSync(site, { mode: 0o700 })
    const exchange = realpathSync(
      mkdtempSync(join(tmpdir(), 'vx-todo-copies-'))
    )
    const lab = await startLab(root, site, site, true, options)
    let result
    try {
      result = await rehearse(lab, exchange, lines, send)
    } finally {
      await lab.stop()
    }
    confirmCreations(root, [result])
    send({
      verified: 'closed-copies-and-go',
      attempts: 2,
      receipts: 1,
      cursor: 1
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  process.umask(0o077)
  process.env.TODO_API_BIN = join(import.meta.dirname, 'todo-api')
  const input = createInterface({ input: process.stdin, terminal: false })
  const close = () => input.close()
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  let step = 'startup'
  try {
    await session(
      input,
      event => {
        step = event.next
        console.log(JSON.stringify(event))
      },
      mobileOptions(process.argv.slice(2))
    )
  } catch (error) {
    if (error.code === 'EADDRINUSE')
      console.error(
        'The loopback port is in use. Leave the other session running and retry later.'
      )
    console.error(
      'Stopped at ' +
        step +
        '. Check the expected command, closed database and sync state. No result recorded.'
    )
    process.exitCode = 1
  } finally {
    input.close()
    process.stdin.unref?.()
  }
}
