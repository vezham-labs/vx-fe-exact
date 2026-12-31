import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import {
  emptySnapshot,
  newDraft,
  saveDraft,
  visibleTodos,
  workspaceService,
  workspaceSync
} from '../src/connected.ts'
import { todoWorkspaceClient } from '../src/generated/workspace.generated.ts'

assert(process.env.TODO_API_BIN, 'Set TODO_API_BIN to the v1 Go reference')
const binary = realpathSync(process.env.TODO_API_BIN)
const folder = mkdtempSync(join(tmpdir(), 'vx-workspaces-'))
const file = join(folder, 'test-access.json')
const identity = (account, workspaces, lifetime = 300000) => {
  const token = randomBytes(32).toString('hex')
  const sha256 = createHash('sha256').update(token).digest('hex')
  return {
    token,
    grant: { account, sha256, workspaces, expires_at_ms: Date.now() + lifetime }
  }
}
const alice = identity('alice', { north: 'editor' })
const bob = identity('bob', { north: 'reader', south: 'editor' })
const carol = identity('carol', { south: 'reader' })
const authorize = (...members) => {
  writeFileSync(
    file + '.next',
    JSON.stringify(members.map(member => member.grant)),
    { mode: 0o600 }
  )
  renameSync(file + '.next', file)
}
// vx-bot/NOTE: Exercise the documented limits against the real loopback routes without sharing stores with the account switching cases.
const checkLimits = async (origin, session) => {
  const workspace = 'team-' + 'x'.repeat(58)
  const editor = identity('writer', { [workspace]: 'editor' })
  const reader = identity('observer', { [workspace]: 'reader' })
  authorize(editor, reader)
  const owner = session(editor, workspace)
  const peer = session(reader, workspace)
  const title = '🐘'.repeat(200)
  const first = owner.save(title, randomUUID(), randomUUID())
  const guest = todoWorkspaceClient(workspace, {
    accountId: 'guest',
    send: (path, body) =>
      fetch(origin + path, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(5000)
      })
  })
  const denied = async response => {
    await response.body?.cancel()
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('www-authenticate'), 'Bearer')
    assert.equal(response.headers.get('cache-control'), 'no-store')
  }
  await Promise.all([
    guest.listChanges(0).then(denied),
    guest.applyMutation(first).then(denied)
  ])
  assert.throws(
    () => owner.client.listChanges(Number.MAX_SAFE_INTEGER + 1),
    /Invalid cursor/
  )
  const invalid = await owner.client.applyMutation({
    ...first,
    title: title + '!'
  })
  await invalid.body?.cancel()
  assert.equal(invalid.status, 400)
  assert.deepEqual(await peer.api.changes(peer.scope, 0), {
    items: [],
    more: false,
    cursor: 0
  })
  console.log(
    'PASS signed routes require bearer access and a 201-character title leaves no change'
  )

  for (let i = 1; i <= 100; i++)
    owner.save('Task ' + i, randomUUID(), randomUUID())
  const queued = owner.read().queue
  // vx-bot/NOTE: Each batch starts from the cursor committed by the previous batch.
  const drain = async before => {
    const { writes, more } = await owner.sync()
    const left = owner.read().queue.length
    assert(writes > 0)
    assert.equal(left, before - writes)
    assert.equal(more, left > 0)
    if (more) return drain(left)
  }
  await drain(queued.length)
  assert.equal(owner.read().cursor, 101)
  const stored = owner.read().rows[first.resource_id].row
  assert.equal(stored.title, title)
  const send = body => owner.api.mutate({ scope: owner.scope, body })
  assert.deepEqual(await send(first), { status: 200, row: stored })
  assert.deepEqual(await send({ ...first, title: 'Different task' }), {
    status: 422
  })
  assert.deepEqual(await send({ ...first, operation_id: randomUUID() }), {
    status: 409,
    current: stored
  })
  const page = after => peer.api.changes(peer.scope, after)
  const a = await page(0)
  const b = await page(a.cursor)
  assert.deepEqual([a.items.length, a.cursor, a.more], [100, 100, true])
  assert.deepEqual([b.items.length, b.cursor, b.more], [1, 101, false])
  assert.deepEqual(
    [...a.items, ...b.items].map(row => row.resource_id),
    queued.map(edit => edit.resource_id)
  )
  assert.deepEqual(await peer.sync(), { writes: 0, pages: 2, more: false })
  assert.deepEqual(peer.titles(), owner.titles())
  assert.equal(peer.read().cursor, 101)
  await Promise.all([owner.close(), peer.close()])
  console.log(
    'PASS 63-character workspace, 200 Unicode characters, replay, conflict and 100 + 1 signed changes'
  )
}

// vx-bot/NOTE: Leave the policy file untouched to simulate a stopped broker.
// The worker still has a minute on its own clock when the API grant expires.
const checkDeadline = async session => {
  const old = identity('owner', { aging: 'editor' }, 2000)
  const fresh = identity('owner', { aging: 'editor' })
  authorize(old, fresh)
  const policy = readFileSync(file)
  const original = session(old, 'aging')
  const renewed = session(fresh, 'aging')
  try {
    const first = original.save('Private receipt', randomUUID(), randomUUID())
    const pending = original.save('Private draft', randomUUID(), randomUUID())
    const submit = (actor, body) =>
      actor.api.mutate({ scope: actor.scope, body })
    const receipt = await submit(original, first)
    assert.equal(receipt.status, 200)
    await delay(Math.max(0, old.grant.expires_at_ms - Date.now()) + 5)
    const denied = async request => {
      const response = await request
      assert.equal(response.status, 401)
      assert.equal(response.headers.get('www-authenticate'), 'Bearer')
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(await response.text(), 'authentication required\n')
    }
    await Promise.all([
      denied(original.client.listChanges(0)),
      denied(original.client.applyMutation(first)),
      denied(original.client.applyMutation(pending))
    ])
    await assert.rejects(original.sync(), {
      name: 'TodoAccessError',
      status: 401
    })
    assert.deepEqual(original.read().queue, [first, pending])
    assert.equal(original.read().cursor, 0)
    assert.deepEqual(await submit(renewed, first), receipt)
    const changes = () => renewed.api.changes(renewed.scope, 0)
    assert.equal((await changes()).cursor, 1)
    await original.close()
    const resumed = original.start(renewed.client)
    try {
      await resumed.sync()
      assert.deepEqual(original.read().queue, [])
      assert.equal(original.read().cursor, 2)
      assert.equal((await resumed.sync()).writes, 0)
    } finally {
      await resumed.close()
    }
    const page = await changes()
    assert.equal(page.cursor, 2)
    assert.deepEqual(
      page.items.map(row => row.resource_id),
      [first.resource_id, pending.resource_id]
    )
    assert(readFileSync(file).equals(policy))
    console.log(
      'PASS expired Go grant blocks reads, replays and writes without broker cleanup. A fresh ticket recovers both edits once'
    )
  } finally {
    await Promise.all([original.close(), renewed.close()])
  }
}

// vx-bot/NOTE: The same account keeps read access after a scope downgrade.
// A server-side change must also stop replay of an already committed mutation.
const checkDowngrade = async session => {
  const editor = identity('dev', { planning: 'editor' })
  const reader = {
    ...editor,
    grant: { ...editor.grant, workspaces: { planning: 'reader' } }
  }
  const alternate = identity('alternate', { planning: 'editor' })
  authorize(editor, alternate)
  const local = session(editor, 'planning')
  const other = session(alternate, 'planning')
  const elsewhere = session(editor, 'separate')
  try {
    const sent = local.save('Already accepted', randomUUID(), randomUUID())
    const pending = local.save('Keep privately', randomUUID(), randomUUID())
    const receipt = await local.api.mutate({ scope: local.scope, body: sent })
    assert.equal(receipt.status, 200)
    authorize(reader, alternate)
    const initial = structuredClone(local.read())
    const changes = () => local.api.changes(local.scope, 0)
    const page = await changes()
    assert.equal(page.cursor, 1)
    assert.equal(page.items[0].resource_id, sent.resource_id)
    // vx-bot/NOTE: A downgrade must block both an accepted replay and a new write even when they arrive together.
    await Promise.all(
      [sent, pending].map(body =>
        assert.rejects(local.api.mutate({ scope: local.scope, body }), {
          name: 'TodoAccessError',
          status: 403
        })
      )
    )
    await assert.rejects(local.sync(), { name: 'TodoAccessError', status: 403 })
    assert.deepEqual(local.read(), initial)
    assert.throws(() => local.start(other.client), /Mismatched Todo client/)
    assert.throws(() => local.start(elsewhere.client), /Mismatched Todo client/)
    authorize(editor, alternate)
    await assert.rejects(local.sync(), { status: 403 })
    assert.deepEqual(await changes(), page)
    await local.close()
    const resumed = local.start()
    try {
      await Promise.all([resumed.sync(), resumed.sync()])
      assert.deepEqual(local.read().queue, [])
      assert.equal((await resumed.sync()).writes, 0)
      const final = await changes()
      assert.equal(final.cursor, 2)
      assert.deepEqual(
        final.items.map(item => item.resource_id),
        [sent.resource_id, pending.resource_id]
      )
    } finally {
      await resumed.close()
    }
    console.log(
      'PASS role downgrade preserves reads, blocks queued edits and replay, and resumes once under the original account and workspace'
    )
  } finally {
    await Promise.all([local.close(), other.close(), elsewhere.close()])
  }
}

let server
try {
  authorize(alice, bob, carol)
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
  server = spawn(binary, [], {
    cwd: folder,
    env: {
      TODO_DB: join(folder, 'tasks'),
      TODO_ACCESS_FILE: file,
      TODO_PORT: String(port)
    },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  await once(server, 'spawn')
  const origin = 'http://127.0.0.1:' + port
  const session = (who, workspaceId, afterWrite) => {
    const scope = { accountId: who.grant.account, workspaceId }
    const client = todoWorkspaceClient(workspaceId, {
      accountId: who.grant.account,
      send: async (path, body) => {
        const response = await fetch(origin + path, {
          method: body ? 'POST' : 'GET',
          headers: {
            authorization: 'Bearer ' + who.token,
            ...(body ? { 'content-type': 'application/json' } : {})
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(5000),
          redirect: 'error'
        })
        if (response.ok && body && afterWrite) await afterWrite()
        return response
      }
    })
    const api = workspaceService(scope, client)
    let current = emptySnapshot(scope)
    const store = {
      read: async () => current,
      update: async fn => {
        current = fn(current)
      }
    }
    const start = (transport = client) =>
      workspaceSync(store, scope, transport, Date.now() + 60000)
    const worker = start()
    const save = (title, itemId, op) => {
      const draft = {
        ...newDraft(scope, itemId, new Date().toISOString()),
        title
      }
      const result = saveDraft(current, draft, op)
      assert.equal(result.status, 'queued')
      current = result.state
      return current.queue.at(-1)
    }
    return {
      scope,
      api,
      client,
      sync: worker.sync,
      close: worker.close,
      start,
      save,
      read: () => current,
      titles: () => visibleTodos(current, scope).items.map(r => r.title)
    }
  }
  const north = session(alice, 'north'),
    south = session(bob, 'south')
  const viewer = session(bob, 'north'),
    outside = session(carol, 'north')
  for (let n = 0; n < 100; n++) {
    assert.equal(server.exitCode, null, 'Local Go service failed to start')
    try {
      await north.sync()
      break
    } catch (err) {
      if (n === 99 || err.cause?.code !== 'ECONNREFUSED') throw err
      await delay(50)
    }
  }
  const id = randomUUID(),
    op = randomUUID()
  assert.throws(
    () => workspaceService(south.scope, north.client),
    /Mismatched Todo client/
  )
  assert.throws(
    () => workspaceService(viewer.scope, north.client),
    /Mismatched Todo client/
  )
  const original = north.save('North notes', id, op)
  south.save('South notes', id, op)
  await Promise.all([north.sync(), south.sync()])
  await viewer.sync()
  assert.deepEqual(viewer.titles(), ['North notes'])
  assert.deepEqual(south.titles(), ['South notes'])
  assert.equal((await outside.client.listChanges(0)).status, 403)
  assert.equal((await outside.client.applyMutation(original)).status, 403)
  assert.equal((await viewer.client.applyMutation(original)).status, 403)
  await assert.rejects(north.api.changes(south.scope, 0), /Wrong Todo session/)
  assert.equal((await north.client.applyMutation(original)).status, 200)
  assert.equal((await (await north.client.listChanges(0)).json()).cursor, 1)
  console.log(
    'PASS independent workspaces, role checks, identical IDs, scoped replay and read denial'
  )
  north.save('Unsent change', randomUUID(), randomUUID())
  authorize(bob, carol)
  await assert.rejects(north.sync(), { name: 'TodoAccessError', status: 401 })
  assert.equal(north.read().queue.length, 1)
  await assert.rejects(
    viewer.api.mutate({ scope: north.scope, body: north.read().queue[0] }),
    /Wrong Todo session/
  )
  assert.equal((await north.client.applyMutation(original)).status, 401)
  assert.equal((await north.client.listChanges(0)).status, 401)
  await viewer.sync()
  assert.deepEqual(viewer.titles(), ['North notes'])
  assert.deepEqual(south.titles(), ['South notes'])
  assert.equal(
    (await fetch(origin + '/api/changes', { redirect: 'error' })).status,
    404
  )
  console.log(
    'PASS revoked account cannot read, replay or drain a pending write, legacy API disabled'
  )
  authorize(alice, bob, carol)
  await assert.rejects(north.sync(), { status: 401 })
  await assert.rejects(outside.sync(), { status: 403 })
  const workspaceRevoked = session(alice, 'north')
  await workspaceRevoked.sync()
  workspaceRevoked.save('Keep in north', randomUUID(), randomUUID())
  authorize(
    { grant: { ...alice.grant, workspaces: { south: 'editor' } } },
    bob,
    carol
  )
  await assert.rejects(workspaceRevoked.sync(), { status: 403 })
  assert.equal(workspaceRevoked.read().queue.length, 1)
  authorize(alice, bob, carol)
  await assert.rejects(workspaceRevoked.sync(), { status: 403 })
  console.log(
    'PASS server revocation halts the worker until an explicit new session'
  )

  let received, release
  const accepted = new Promise(resolve => {
    received = resolve
  })
  const response = new Promise(resolve => {
    release = resolve
  })
  const first = session(alice, 'north', async () => {
    received()
    await response
  })
  const pending = first.save('Receipt interrupted', randomUUID(), randomUUID())
  const flight = first.sync()
  await Promise.race([accepted, flight])
  const closed = first.close()
  release()
  await assert.rejects(flight, /session has ended/)
  await closed
  assert.deepEqual(first.read().queue, [pending])
  assert.equal(first.read().cursor, 0)
  await assert.rejects(first.sync(), /session has ended/)
  await south.sync()
  assert.deepEqual(south.titles(), ['South notes'])
  const next = first.start()
  await next.sync()
  assert.equal(first.read().cursor, 2)
  assert.equal(first.read().queue.length, 0)
  assert.deepEqual(first.titles().sort(), [
    'North notes',
    'Receipt interrupted'
  ])
  assert.equal((await (await north.client.listChanges(0)).json()).cursor, 2)
  await next.close()
  console.log(
    'PASS switch during an accepted write, isolated retry and exactly one server change'
  )
  await checkLimits(origin, session)
  await checkDowngrade(session)
  await checkDeadline(session)
} finally {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const exit = once(server, 'exit')
    server.kill('SIGTERM')
    await exit
  }
  rmSync(folder, { recursive: true, force: true })
}
