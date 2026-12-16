import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import {
  buildMac,
  macSession
} from '../../../vx/tools/native/connected-mac.mjs'

const product = 'reminders'
const binary = realpathSync(process.env.TODO_API_BIN)
const token = () => randomBytes(32).toString('hex')
const alice = token(),
  bob = token()
const folder = mkdtempSync(join(tmpdir(), 'reminders-test-'))
const file = join(folder, 'access.json')
const grant = (account, credential) => ({
  account,
  sha256: createHash('sha256').update(credential).digest('hex'),
  workspaces: { north: 'editor' }
})
const listen = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
const server = createServer()
let child, session, proxy, origin
const path = list => '/api/v1/workspaces/north/reminders/' + list
let offline = false,
  lost = false
const call = (who, list, body) =>
  fetch(origin + path(list), {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: 'Bearer ' + who,
      'content-type': 'application/json'
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(5000)
  })
const remote = async (who, list, cmd, code = 200) => {
  const res = await call(who, list, cmd)
  assert.equal(res.status, code, list + ' ' + cmd?.type)
  if (code === 200) return res.json()
}
const change = (who, list, base, patch) =>
  remote(who, list, { operation: randomUUID(), base, ...patch })
const share = (role, base) =>
  change(bob, 'team', base, { type: 'share', member: 'alice', role })
try {
  writeFileSync(
    file,
    JSON.stringify([grant('alice', alice), grant('bob', bob)]),
    { mode: 0o600 }
  )
  const port = await listen(server)
  await new Promise(resolve => server.close(resolve))
  origin = 'http://127.0.0.1:' + port
  child = spawn(binary, [], {
    cwd: folder,
    env: {
      TODO_DB: join(folder, 'pilot'),
      TODO_ACCESS_FILE: file,
      TODO_PORT: String(port)
    },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  await once(child, 'spawn')
  for (let attempt = 0; ; attempt++) {
    assert.equal(child.exitCode, null)
    try {
      await remote(bob, 'personal', undefined, 403)
      break
    } catch (err) {
      if (attempt > 80 || err.cause?.code !== 'ECONNREFUSED') throw err
      await delay(60)
    }
  }
  await change(alice, 'personal', 0, { type: 'create' })
  await change(alice, 'personal', 1, { type: 'add', title: 'Personal plan' })
  await change(bob, 'team', 0, { type: 'create' })
  await change(bob, 'team', 1, { type: 'add', title: 'Renew subscription' })
  const edit = {
    id: '1',
    version: 1,
    title: 'Renew subscription',
    note: 'Review invoice',
    daily: true,
    day: '2028-02-28',
    time: '08:30'
  }
  await change(bob, 'team', 2, { type: 'edit', edit })
  await share('editor', 3)
  // vx-bot/NOTE: Bind the synthetic identity only in this local relay. No token enters the app or its snapshots.
  proxy = createServer(async (req, res) => {
    try {
      const list = ['team', 'personal'].find(value => path(value) === req.url)
      assert(
        list && !req.headers.origin && ['GET', 'POST'].includes(req.method)
      )
      if (offline) {
        res.writeHead(503)
        res.end()
        return
      }
      const chunks = []
      let length = 0
      for await (const part of req) {
        length += part.length
        assert(length <= 32768)
        chunks.push(part)
      }
      const update =
        req.method === 'POST' ? JSON.parse(Buffer.concat(chunks)) : undefined
      const response = await call(alice, list, update)
      const payload = await response.text()
      if (update && lost) {
        lost = false
        res.writeHead(503)
        res.end()
        return
      }
      res.writeHead(response.status, {
        'content-type': 'application/json',
        'cache-control': 'no-store'
      })
      res.end(payload)
    } catch {
      res.writeHead(400)
      res.end()
    }
  })
  const api = 'http://127.0.0.1:' + (await listen(proxy))
  const app = buildMac({ api, folder, product })
  const name = 'reminder-' + randomUUID()
  const start = async first => {
    session = await macSession({ app, folder, name, first, product })
    return session.read()
  }
  const restart = async () => {
    await session.close()
    session = undefined
    return start(false)
  }
  const tap = id => session.act(id)
  const field = (id, text) => session.act(id, { op: 'type', text })
  const has = async id =>
    (await session.tree()).some(node => node.props.testId === id)
  const sync = () => tap('sync')
  const queued = async id => assert.equal((await tap(id)).pending, true, id)
  await start(true)
  const mine = await sync()
  assert.equal(mine.role, 'owner', mine.message)
  assert.equal(mine.items[0].title, 'Personal plan')
  assert(await has('share'))
  await remote(bob, 'personal', undefined, 403)
  await queued('share')
  assert.equal((await sync()).sharedWith, 'editor')
  assert.equal((await remote(bob, 'personal')).role, 'editor')
  await queued('viewer')
  assert.equal((await sync()).sharedWith, 'viewer')
  assert.equal((await remote(bob, 'personal')).role, 'viewer')
  await queued('unshare')
  assert.equal((await sync()).sharedWith, 'private')
  await remote(bob, 'personal', undefined, 403)
  console.log('PASS personal list, owner sharing, downgrade and removal')
  await tap('team')
  assert.equal((await sync()).role, 'editor')
  assert(!(await has('share')))
  const detail = async () =>
    (await session.tree()).find(n => n.props.testId === 'detail-title')?.props
      .text
  await tap('open-1')
  assert.equal(await detail(), 'Renew subscription')
  await tap('close')
  await tap('personal')
  await field('navigation', '/lists/team/1')
  assert.equal(await detail(), 'Renew subscription')
  await tap('close')
  await field('navigation', '/lists/other/1')
  assert(await has('missing'))
  assert.equal(await detail(), undefined)
  await tap('close')
  console.log('PASS same reminder by list and route, unknown list rejected')
  offline = true
  await tap('edit-1')
  await field('note', 'Offline proposal')
  await field('navigation', '/lists/personal/1')
  assert(await has('note'))
  await queued('save')
  assert((await sync()).pending)
  const saved = await restart()
  assert.equal(saved.items[0].title, 'Personal plan')
  const local = await tap('team')
  assert.equal(local.items[0].note, 'Offline proposal')
  assert(local.pending)
  await change(bob, 'team', 4, {
    type: 'edit',
    edit: { ...edit, version: 2, note: 'Server version' }
  })
  offline = false
  const conflict = await sync()
  assert(conflict.conflict)
  assert.equal(conflict.draft, 'Offline proposal')
  assert.equal(conflict.items[0].note, 'Server version')
  await restart()
  assert((await tap('team')).conflict)
  assert(await has('discard'))
  assert.equal((await tap('discard')).pending, false)
  console.log(
    'PASS offline note, restart, stale update, conflict review and explicit discard'
  )
  await queued('toggle-1')
  lost = true
  assert((await sync()).pending)
  assert(!lost)
  await restart()
  const pending = await tap('team')
  assert(pending.pending)
  const completed = await sync()
  assert.equal(completed.items.length, 2)
  assert.equal(completed.items[1].day, '2028-02-29')
  assert.equal(completed.revision, 6)
  assert.equal(completed.pending, false)
  assert.equal((await remote(bob, 'team')).items.length, 2)
  console.log('PASS lost response, cold retry, exactly one leap-day successor')
  await share('viewer', 6)
  const readOnly = await sync()
  assert.equal(readOnly.role, 'viewer')
  assert(!readOnly.editable && !(await has('edit-1')))
  assert(
    (await session.tree()).find(node => node.props.testId === 'toggle-1').props
      .disabled
  )
  await share('editor', 7)
  assert((await sync()).editable)
  await queued('toggle-2')
  await share('removed', 8)
  const revoked = await sync()
  assert.equal(revoked.items.length, 0)
  assert.equal(revoked.pending, false)
  assert.equal(revoked.role, 'removed')
  await restart()
  assert.equal((await tap('team')).items.length, 0)
  await field('navigation', '/lists/team/1')
  assert(await has('missing'))
  assert.equal(await detail(), undefined)
  assert.equal((await remote(bob, 'team')).items[1].done, false)
  console.log(
    'PASS viewer UI, revoked offline upload and removal of scoped local content'
  )
} finally {
  await session?.close()
  proxy?.close()
  proxy?.closeAllConnections()
  if (child?.pid && child.exitCode === null) {
    const exited = once(child, 'exit')
    child.kill('SIGTERM')
    await exited
  }
  rmSync(folder, { recursive: true, force: true })
}
