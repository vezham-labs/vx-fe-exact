import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { workspaceFixture } from '../native-kit/workspace-fixture.mjs'

const origin = 'http://127.0.0.1'
const mutation = async function* () {
  yield Buffer.from('{"operation_id":"queued"}')
}

const setup = t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-todo-session-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const lab = workspaceFixture(dir)
  const session = lab.issue('alice', 'north')
  const send = async (body, workspace = 'north', grant = session) => {
    const url = new URL(
      '/api/v1/workspaces/' +
        workspace +
        (body ? '/mutations' : '/changes?after=0'),
      origin
    )
    const request = {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer ' + grant.ticket,
        'x-vx-lab': 'todos',
        'content-type': 'application/json'
      },
      [Symbol.asyncIterator]: body
    }
    const response = {
      writeHead(status) {
        this.status = status
        return this
      },
      end(payload) {
        this.payload = payload
      }
    }
    await lab.serve(request, response, origin, origin, url)
    return { status: response.status, payload: response.payload }
  }
  return { lab, send, ttlMs: session.ttlMs }
}

test('a new ticket never extends an existing Go grant', t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const { lab, ttlMs } = setup(t)
  const deadline = now + ttlMs
  const policy = () => JSON.parse(readFileSync(lab.file, 'utf8'))
  const [first] = policy()
  assert.equal(first.expires_at_ms, deadline)
  now += 100
  const fresh = lab.issue('alice', 'north')
  const [original, second] = policy()
  assert.deepEqual(original, first)
  assert.equal(second.expires_at_ms, now + fresh.ttlMs)
  assert.notEqual(original.sha256, second.sha256)
  assert(!readFileSync(lab.file, 'utf8').includes(fresh.ticket))
  now = deadline
  lab.issue('bob', 'north')
  const remaining = policy()
  assert.equal(remaining.length, 2)
  assert(!remaining.some(grant => grant.sha256 === first.sha256))
  assert.deepEqual(remaining[0], second)
})

test('expiry while a write uploads leaves Go untouched until the owner retries', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const { lab, send, ttlMs } = setup(t)
  const go = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('receipt')
  )
  async function* write() {
    yield Buffer.from('{"operation_id":')
    now += ttlMs
    yield Buffer.from('"queued"}')
  }
  assert.deepEqual(await send(write), { status: 401, payload: undefined })
  assert.equal(go.mock.callCount(), 0)
  assert.deepEqual(lab.operations, [])
  assert.deepEqual(JSON.parse(readFileSync(lab.file, 'utf8')), [])
  const fresh = lab.issue('alice', 'north')
  assert.deepEqual(await send(mutation, 'north', fresh), {
    status: 200,
    payload: 'receipt'
  })
  assert.deepEqual(lab.operations, ['queued'])
})

for (const [operation, upstream, denied] of [
  ['feed', 200, 401],
  ['receipt', 200, 403],
  ['conflict', 409, 403]
]) {
  test(
    'suppress the ' + operation + ' when access changes to ' + denied,
    async t => {
      const { lab, send } = setup(t)
      t.mock.method(globalThis, 'fetch', async () => ({
        ok: upstream === 200,
        status: upstream,
        headers: new Headers(),
        async text() {
          lab.revoke('alice', denied)
          return 'private row'
        }
      }))
      const body = operation === 'feed' ? undefined : mutation
      assert.deepEqual(await send(body), { status: denied, payload: undefined })
    }
  )
}

test('a North ticket cannot access South or regain access on a new login', async t => {
  const { lab, send } = setup(t)
  const go = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('private')
  )
  assert.deepEqual(await send(undefined, 'south'), {
    status: 403,
    payload: undefined
  })
  lab.revoke('alice', 401)
  lab.issue('alice', 'north')
  assert.deepEqual(await send(), { status: 401, payload: undefined })
  assert.equal(go.mock.callCount(), 0)
})
