import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { recoveryBinaries } from '../../vx/tools/release/recovery-binaries.mjs'
import { freePort, startAPI } from '../crm-native/lab/go.mjs'
import { save, sync, visitApp, wait } from '../crm-native/lab/mac-probe.mjs'
import { oidcFixture } from '../todos-e2e/tools/oidc-provider.mjs'
import { crmClient } from './native-session.mjs'
import { bind, receipt, setMembership } from './recovery.mjs'

// vx-bot/NOTE: Disposable local issuer only. The launcher completes PKCE.
// The actual Apple host must identify its owner and role through Go on each request.
const binary = recoveryBinaries()
const folder = mkdtempSync(join(tmpdir(), 'vx-crm-apple-'))
const profile = join(folder, 'app')
const lease = join(profile, 'lease.json')
const queued = () => readFileSync(join(profile, 'alice.north.1.json'), 'utf8')
const draft = 'Send the revised offer'
const north = '/api/v1/workspaces/north/crm/contacts/1'
const account = '/auth/native/north/crm'
const denied = 'Session unavailable. Reopen to verify access.'
const responses = []
let origin, fixture, stop
const relay = createServer((req, res) => {
  if (
    !origin ||
    req.headers.host !== new URL(origin).host ||
    !(
      (req.url === account && req.method === 'GET') ||
      (req.url === north && ['GET', 'POST'].includes(req.method))
    )
  )
    return res.writeHead(403).end()
  res.on('finish', () => responses.push([req.method, req.url, res.statusCode]))
  fixture.forward(req, res)
})

try {
  mkdirSync(profile, { mode: 0o700 })
  origin = (await bind(relay)).replace('127.0.0.1', 'localhost')
  const port = await freePort()
  const client = crmClient(origin)
  fixture = await oidcFixture({
    bind,
    folder,
    origin,
    native: client.grant,
    api: 'http://127.0.0.1:' + port,
    mutation: req => req.method === 'POST' && req.url === north
  })
  const start = async slot => {
    await stop?.()
    const old = slot === 'previous'
    if (old) fixture.policy()
    else setMembership(fixture)
    stop = await startAPI(folder, port, fixture.file, true, {
      binary: binary(slot),
      probe: old ? 'changes?after=0' : 'crm/contacts/1'
    })
  }
  const checkPublic = raw => client.grant.checkPublic(raw)
  let launches = 0
  const visit = async (label, session, who, steps, visible, hidden = []) => {
    assert(session.expires > Date.now())
    writeFileSync(
      lease,
      JSON.stringify({
        oidc: true,
        account: who,
        workspace: 'north',
        contact: 1,
        epoch: randomUUID(),
        token: session.access,
        expires: session.expires,
        port: relay.address().port
      }),
      { flag: 'wx', mode: 0o600 }
    )
    const before = responses.length
    try {
      await visitApp(folder, label, steps, visible, hidden, checkPublic)
      for (const name of readdirSync(profile))
        if (name.endsWith('.json') && name !== 'lease.json')
          checkPublic(readFileSync(join(profile, name), 'utf8'))
      launches++
      return responses.slice(before)
    } finally {
      rmSync(lease, { force: true })
    }
  }
  const read = [
    ['GET', account, 200],
    ['GET', north, 200]
  ]
  const closed = async (label, session, who, status) => {
    const actual = await visit(
      label,
      session,
      who,
      [wait('denied')],
      [denied],
      [draft, 'Save offline', 'Sync', 'Revision 0', 'Revision 1']
    )
    assert.deepEqual(actual, [['GET', account, status]])
  }
  await start('candidate')
  const alice = await client.authorize(fixture.issuer)
  assert.deepEqual(
    await visit('queue', alice, 'alice', save(draft), [
      draft,
      'Revision 0',
      'Sync'
    ]),
    read
  )
  const initial = queued(),
    pending = JSON.parse(initial).pending
  assert(pending.operation && pending.note === draft && pending.base === 0)
  assert.equal(fixture.writes.length, 0)

  await start('previous')
  await closed('before-crm', alice, 'alice', 403)
  assert.equal(queued(), initial)
  await start('candidate')
  const bob = await client.authorize(fixture.issuer, 'subject-02')
  await closed('different-account', bob, 'alice', 200)
  assert.deepEqual(
    await visit(
      'other-editor',
      bob,
      'bob',
      [wait('draft')],
      ['Revision 0', 'Save offline'],
      [draft, 'Sync']
    ),
    read
  )
  setMembership(fixture, 'reader')
  assert.deepEqual(
    await visit(
      'reader',
      alice,
      'alice',
      [wait('reader')],
      ['Read only'],
      [draft, 'Sync', 'Save offline']
    ),
    read
  )
  setMembership(fixture, '')
  await closed('membership-removed', alice, 'alice', 403)
  setMembership(fixture)
  await alice.revoke()
  await closed('token-revoked', alice, 'alice', 401)
  assert.equal(queued(), initial)
  assert.equal(fixture.writes.length, 0)

  const owner = await client.authorize(fixture.issuer)
  fixture.drop()
  const attempt = await visit(
    'lost-reply',
    owner,
    'alice',
    [...sync, wait('denied')],
    [denied],
    [draft, 'Sync']
  )
  assert.deepEqual(attempt, [
    ...read,
    ['GET', account, 200],
    ['POST', north, 503]
  ])
  assert(fixture.lost)
  assert.equal(fixture.writes.length, 1)
  assert.deepEqual(JSON.parse(fixture.writes[0]), pending)
  assert.equal(queued(), initial)
  receipt(folder, pending.operation, draft)
  await start('previous')
  await closed('rollback-after-write', owner, 'alice', 403)
  assert.equal(queued(), initial)
  receipt(folder, pending.operation, draft)
  await start('repeat')
  const replay = await visit(
    'restore-retry',
    owner,
    'alice',
    [...sync, wait('draft')],
    ['Revision 1', draft],
    ['Sync']
  )
  assert.deepEqual(replay, [
    ...read,
    ['GET', account, 200],
    ['POST', north, 200],
    ...read
  ])
  assert.deepEqual(
    await visit(
      'reopen',
      owner,
      'alice',
      [wait('draft')],
      ['Revision 1', draft],
      ['Sync']
    ),
    read
  )
  const stored = JSON.parse(queued())
  assert.equal(stored.pending, null)
  assert.deepEqual(stored.accepted, { version: 1, note: draft })
  assert.equal(fixture.writes.length, 2)
  assert.equal(fixture.writes[0], fixture.writes[1])
  receipt(folder, pending.operation, draft)
  client.grant.verify()
  assert.equal(client.grant.checks.exchanged, 3)
  assert.equal(client.grant.checks.revoked, 1)
  console.log(
    'PASS AppKit and Go recovery',
    launches,
    'launches, two downgrades, one revision and one receipt'
  )
} finally {
  await stop?.()
  await fixture?.stop()
  relay.close()
  relay.closeAllConnections()
  rmSync(folder, { recursive: true, force: true })
}
