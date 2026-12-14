import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'

import { listen, sign } from './pairing.mjs'

const client = {
  exact: 'sdk',
  target: 'aarch64-apple-darwin',
  compatibilityId: 'native'
}
const worker = async (t, project = 'todos') => {
  let now = 0,
    ticket
  const service = await listen({
    project,
    client,
    clock: () => now,
    onInvite: next => {
      ticket = next
    }
  })
  t.after(() => service.close())
  const connect = (invite = ticket) => {
    let counter = 0
    const key = invite.code.split('.').at(-1)
    return async (
      op,
      { since = 0, seq = ++counter, host = client, auth = key, origin } = {}
    ) => {
      const nonce = randomBytes(16).toString('hex')
      const response = await fetch(
        'http://127.0.0.1:' + invite.port + '/' + op,
        {
          method: 'POST',
          headers: {
            'vx-counter': String(seq),
            'vx-revision': String(since),
            'vx-request': nonce,
            'vx-client': Buffer.from(JSON.stringify(host)).toString('base64'),
            'vx-proof': sign(
              auth,
              [invite.id, invite.project, op, seq, since, nonce].join('/')
            ),
            ...(origin ? { origin } : {})
          }
        }
      )
      const data = await response.text()
      if (response.ok)
        assert.equal(
          response.headers.get('vx-signature'),
          sign(key, nonce + '/' + data)
        )
      return response.ok ? JSON.parse(data) : response.status
    }
  }
  return {
    service,
    connect,
    invite: () => ticket,
    advance: ms => {
      now += ms
    }
  }
}

test('a private invitation is single-use and bound to the installed client', async t => {
  const { connect, invite, advance } = await worker(t)
  const ticket = invite()
  assert(!ticket.invitation.includes(ticket.code.split('.').at(-1)))
  const ask = connect()
  assert.equal(await ask('poll'), 409)
  assert.equal(await ask('pair', { origin: 'https://example.invalid' }), 403)
  assert.equal(await ask('pair', { auth: 'different' }), 403)
  assert.equal(await ask('pair', { host: { ...client, target: 'other' } }), 412)
  assert.equal((await ask('pair')).revision, 0)
  assert.equal(await ask('pair'), 409)
  assert.equal(await ask('poll', { seq: 1 }), 409)
  advance(3600001)
  assert.equal(await ask('poll'), 410)
  assert.notEqual(ticket.id, invite().id)
  const expired = connect()
  advance(120001)
  assert.equal(await expired('pair'), 410)
})

test('each workspace keeps its own last good revision and revokes the old client', async t => {
  const a = await worker(t),
    b = await worker(t, 'inventory')
  const ask = a.connect(),
    second = b.connect()
  const leak = a.invite().code.split('.').at(-1)
  a.service.publish({ plan: 'only A' })
  b.service.publish({ plan: 'only B' })
  assert.equal(await second('pair', { auth: leak }), 403)
  assert.equal((await ask('pair')).generation.plan, 'only A')
  assert.equal((await second('pair')).generation.plan, 'only B')
  a.service.failed()
  assert.deepEqual(await ask('poll', { since: 1 }), {
    project: 'todos',
    failure: true,
    revision: 1,
    generation: null
  })
  assert.equal((await ask('poll')).generation.plan, 'only A')
  a.service.publish({ plan: 'recovered' })
  assert.equal((await ask('poll', { since: 1 })).generation.plan, 'recovered')
  assert.equal((await ask('close')).generation, null)
  assert.equal(await ask('poll'), 403)
  assert.equal((await second('poll')).generation.plan, 'only B')
  b.service.revoke()
  assert.equal(await second('poll'), 403)
  assert.equal((await b.connect()('pair')).revision, 1)
})
