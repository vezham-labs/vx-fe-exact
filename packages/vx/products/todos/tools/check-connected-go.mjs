import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import {
  applyChanges,
  discardRejected,
  emptySnapshot,
  newDraft,
  openDraft,
  pendingWrites,
  saveDraft,
  settleWrite,
  syncTodos,
  visibleTodos
} from '../src/connected.ts'

assert(
  process.env.TODO_API_BIN,
  'Set TODO_API_BIN to the compiled loopback todo-api'
)
const binary = realpathSync(process.env.TODO_API_BIN)
const scope = { accountId: 'tester', workspaceId: 'disposable' }
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const time = '2026-12-16T00:00:00Z'
const directory = mkdtempSync(join(tmpdir(), 'vx-todo-api-'))
const database = join(directory, 'todos.sqlite')
const restartClient = state => {
  const file = join(directory, 'snapshot.json')
  writeFileSync(file, JSON.stringify(state), { mode: 0o600 })
  return JSON.parse(readFileSync(file, 'utf8'))
}
let server, origin
const get = async path => {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(5000),
    redirect: 'error'
  })
  if (!response.ok) throw Error('Unexpected feed status ' + response.status)
  assert.equal(response.status, 200)
  return response.json()
}
const post = async body =>
  fetch(origin + 'mutations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
    redirect: 'error'
  })
const start = async () => {
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const port = listener.address().port
  await new Promise((resolve, reject) =>
    listener.close(error => (error ? reject(error) : resolve()))
  )
  origin = 'http://127.0.0.1:' + port + '/api/'
  server = spawn(binary, [], {
    cwd: directory,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { TODO_DB: database, TODO_PORT: String(port) }
  })
  await once(server, 'spawn')
  const [message] = await once(server.stdout, 'data', {
    signal: AbortSignal.timeout(10000)
  })
  assert(String(message).includes('127.0.0.1:' + port))
  for (let attempt = 0; attempt < 50; attempt++) {
    assert.equal(server.exitCode, null, 'Todo API stopped during startup')
    try {
      await get('changes?after=0')
      return
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED') throw error
    }
    await delay(50)
  }
  throw Error('Todo API startup timed out')
}
const stop = async () => {
  if (!server?.pid || server.exitCode !== null || server.signalCode !== null)
    return
  const exit = once(server, 'exit')
  server.kill('SIGTERM')
  await exit
}
const local = (s, draft, n) => {
  const edited = saveDraft(s, draft, uuid(n))
  assert.equal(edited.status, 'queued')
  return edited.state
}
const next = s => pendingWrites(s, scope)[0]
const open = state => {
  const draft = openDraft(state, scope, uuid(1))
  assert(draft)
  return draft
}
const push = async (state, status = 200) => {
  const request = next(state)
  const response = await post(request.body)
  assert.equal(response.status, status)
  const data = await response.json()
  return settleWrite(
    state,
    request,
    status === 409 ? { status, current: data.current } : { status, row: data }
  )
}
const pull = async state => {
  const page = await get('changes?after=' + state.cursor)
  return applyChanges(state, scope, state.cursor, page)
}

try {
  await start()
  assert.deepEqual(await get('changes?after=0'), {
    cursor: 0,
    items: [],
    more: false
  })
  let a = emptySnapshot(scope),
    b = emptySnapshot(scope)
  a = local(a, { ...newDraft(scope, uuid(1), time), title: '  Milk  ' }, 10)
  const request = next(a)
  const response = await post(request.body)
  assert.equal(response.status, 200)
  // vx-bot/NOTE: Drop the receipt after commit and restart both peers before retrying.
  await response.body.cancel()
  await stop()
  a = restartClient(a)
  await start()
  assert.equal(JSON.stringify(next(a)), JSON.stringify(request))
  a = await push(a)
  assert.equal(a.queue.length, 0)
  const altered = structuredClone(request.body)
  altered.title = 'Changed'
  const reused = await post(altered)
  assert.equal(reused.status, 422)
  await reused.text()
  b = await pull(b)
  assert.equal(b.cursor, 1)
  assert.equal(open(b).title, 'Milk')
  assert.equal(open(b).version, 1)
  console.log(
    'PASS lost acknowledgement across API and client restart, one insert and 422 on altered replay'
  )

  const stale = { ...open(a), title: 'Old title edit' }
  b = await push(local(b, { ...open(b), done: true }, 11))
  a = await pull(a)
  assert.equal(visibleTodos(a, scope).remaining, 0)
  assert.equal(open(a).version, 2)
  assert.deepEqual(saveDraft(a, stale, uuid(12)), {
    status: 'stale',
    draft: stale
  })
  console.log(
    'PASS second client completion and retention of the stale editor draft'
  )

  a = local(a, { ...open(a), title: 'Offline edit' }, 13)
  b = await push(local(b, { ...open(b), title: 'Remote edit' }, 14))
  const waiting = next(a)
  a = await push(a, 409)
  assert.equal(a.blocked[uuid(1)], 409)
  assert.equal(a.rows[uuid(1)].row.title, 'Remote edit')
  assert.equal(a.queue[0].title, 'Offline edit')
  assert.equal(pendingWrites(a, scope).length, 0)
  a = discardRejected(a, waiting)
  assert.equal(open(a).version, 3)
  a = await push(local(a, { ...open(a), title: 'Reviewed edit' }, 15))
  b = await pull(b)
  assert.equal(open(b).title, 'Reviewed edit')
  assert.equal(open(b).version, 4)
  const beforeDelete = open(a)
  b = await push(local(b, { ...open(b), deleted: true }, 16))
  a = await pull(restartClient(a))
  assert.deepEqual(visibleTodos(a, scope), { items: [], remaining: 0 })
  assert.equal(saveDraft(a, beforeDelete, uuid(17)).status, 'stale')
  assert.equal(a.cursor, 5)
  console.log(
    'PASS HTTP 409, explicit conflict review, replacement edit and deletion convergence'
  )

  for (let n = 0; n < 101; n++) {
    b = await push(
      local(
        b,
        { ...newDraft(scope, uuid(1000 + n), time), title: 'Task ' + n },
        2000 + n
      )
    )
  }
  const first = await get('changes?after=' + a.cursor)
  assert.equal(first.items.length, 100)
  assert.equal(first.more, true)
  a = applyChanges(a, scope, a.cursor, first)
  a = restartClient(a)
  const last = await get('changes?after=' + a.cursor)
  assert.equal(last.items.length, 1)
  assert.equal(last.more, false)
  a = applyChanges(a, scope, a.cursor, last)
  assert.equal(a.cursor, 106)
  assert.equal(visibleTodos(a, scope).remaining, 101)
  assert.deepEqual(visibleTodos(a, scope), visibleTodos(b, scope))
  console.log(
    'PASS 100 + 1 feed across client restart and convergence at cursor 106'
  )

  let client = emptySnapshot(scope)
  const store = {
    read: async () => client,
    update: async transform => {
      client = restartClient(transform(client))
    }
  }
  let lose = true
  const service = {
    changes: async (who, cursor) => {
      assert.deepEqual(who, scope)
      return get('changes?after=' + cursor)
    },
    mutate: async write => {
      assert.deepEqual(write.scope, scope)
      const response = await post(write.body)
      assert.equal(response.status, 200)
      if (lose) {
        lose = false
        await response.body.cancel()
        throw Error('Lost acknowledgement')
      }
      return { status: 200, row: await response.json() }
    }
  }
  const run = () => syncTodos(store, service, scope, () => true)
  assert.deepEqual(await run(), { writes: 0, pages: 2, more: false })
  assert.deepEqual(visibleTodos(client, scope), visibleTodos(a, scope))
  client = local(
    client,
    { ...newDraft(scope, uuid(4000), time), title: 'Resumed task' },
    4001
  )
  const persisted = JSON.stringify(client)
  await assert.rejects(run(), /Lost acknowledgement/)
  assert.equal(JSON.stringify(client), persisted)
  await stop()
  client = JSON.parse(persisted)
  await start()
  assert.deepEqual(await run(), { writes: 1, pages: 1, more: false })
  assert.equal(client.cursor, 107)
  a = await pull(a)
  assert.deepEqual(visibleTodos(a, scope), visibleTodos(client, scope))
  console.log(
    'PASS shared sync loop, two pages, lost receipt and retry after restart at cursor 107'
  )
} finally {
  await stop()
  rmSync(directory, { recursive: true, force: true })
}
