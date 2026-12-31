import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

import { freePort, startAPI } from '../../../apps/crm-native/lab/go.mjs'
import {
  notePath,
  openNote,
  saveNote,
  syncNote
} from '../../../packages/vx/products/crm/src/connected.ts'
import { todoWorkspaceClient } from '../../../packages/vx/products/todos/src/generated/workspace.generated.ts'
import { buildService, sha256 } from './api-build.mjs'

// vx-bot/NOTE: Supply only trusted local source revisions. All four starts share
// the same disposable SQLite directory. No existing service or policy is used.
process.umask(0o077)
const repo = realpathSync(
  process.env.VX_API_REPO ||
    resolve(import.meta.dirname, '../../../../27-vx-be')
)
const previous = process.env.VX_API_PREVIOUS
const current = process.env.VX_API_CURRENT
for (const rev of [previous, current])
  assert.match(rev ?? '', /^[a-f0-9]{40}$/, 'Supply two full Go commit IDs')
assert.notEqual(previous, current)
const out = process.env.VX_API_OUTPUT
assert(out && isAbsolute(out), 'Choose a new absolute VX_API_OUTPUT directory')
mkdirSync(out, { mode: 0o700 })

const build = (name, revision) => {
  console.log('Building', name, revision)
  const bin = join(out, name)
  return { bin, proof: buildService(repo, revision, bin) }
}
const old = build('previous', previous)
const first = build('candidate', current)
const second = build('repeat', current)
assert.deepEqual(
  first.proof,
  second.proof,
  'Two clean builds of the candidate differed'
)
assert(readFileSync(first.bin).equals(readFileSync(second.bin)))
const schema = sha256(
  readFileSync(
    new URL(
      '../../../packages/vx/products/todos/src/generated/openapi.v1.json',
      import.meta.url
    )
  )
)
for (const app of [old, first, second])
  assert.equal(
    app.proof.schema,
    schema,
    'Review the Todos contract before testing this pair'
  )
const crmSchema = sha256(
  readFileSync(
    new URL(
      '../../../packages/vx/products/crm/src/generated/crm.openapi.v1.json',
      import.meta.url
    )
  )
)
assert.equal(
  first.proof.crmSchema,
  crmSchema,
  'Candidate must include the reviewed CRM contract'
)
console.log(
  'PASS both clean candidate builds match the reviewed Todos and CRM APIs and each other'
)

const folder = mkdtempSync(join(tmpdir(), 'vx-api-rollback-'))
const policy = join(folder, 'access.json')
const token = randomBytes(32).toString('hex')
const provision = crm => {
  const grant = {
    account: 'alice',
    sha256: sha256(token),
    expires_at_ms: Date.now() + 180000,
    workspaces: { north: 'editor', south: 'reader' },
    ...(crm ? { crm_workspaces: { north: 'editor' } } : {})
  }
  writeFileSync(policy + '.next', JSON.stringify([grant]), {
    flag: 'wx',
    mode: 0o600
  })
  renameSync(policy + '.next', policy)
}
const scope = { account: 'alice', workspace: 'north', contact: 1 }
const queue = join(folder, 'queue.json')
const phases = []
const run = async (app, crm, label, check) => {
  assert.equal(sha256(readFileSync(app.bin)), app.proof.executable)
  provision(crm)
  const port = await freePort()
  const stop = await startAPI(folder, port, policy, false, {
    binary: app.bin,
    probe: 'changes?after=0'
  })
  try {
    const call = async (path, body) => {
      const response = await fetch('http://127.0.0.1:' + port + path, {
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        method: body ? 'POST' : 'GET',
        headers: {
          authorization: 'Bearer ' + token,
          connection: 'close',
          ...(body ? { 'content-type': 'application/json' } : {})
        },
        body: body || undefined
      })
      if (response.status !== 404)
        assert.equal(response.headers.get('cache-control'), 'no-store')
      return { status: response.status, text: await response.text() }
    }
    const todo = workspace =>
      todoWorkspaceClient(workspace, {
        accountId: scope.account,
        send: (path, body) => call(path, body && JSON.stringify(body))
      })
    const host = {
      scope,
      active: () => true,
      uuid: async () => randomUUID(),
      request: body => call(notePath(scope), body),
      read: async () => readFileSync(queue, 'utf8'),
      replace: async (before, after) => {
        if (readFileSync(queue, 'utf8') !== before) return false
        writeFileSync(queue + '.next', after, { flag: 'wx', mode: 0o600 })
        renameSync(queue + '.next', queue)
        return true
      }
    }
    assert.deepEqual(ok(await todo('south').listChanges(0)), {
      items: [],
      cursor: 0,
      more: false
    })
    if (crm)
      assert.equal(
        (await call(notePath({ ...scope, workspace: 'south' }))).status,
        403
      )
    await check(todo('north'), host)
    phases.push(label)
    console.log('PASS', label)
  } finally {
    await stop()
  }
}
const ok = response => {
  assert.equal(response.status, 200)
  return JSON.parse(response.text)
}
const write = {
  operation_id: randomUUID(),
  resource_id: randomUUID(),
  base_version: 0,
  title: 'Before upgrade',
  done: false,
  deleted: false,
  client_created_at: new Date().toISOString()
}
const update = {
  ...write,
  operation_id: randomUUID(),
  base_version: 1,
  title: 'At upgrade'
}
const after = {
  ...write,
  operation_id: randomUUID(),
  base_version: 2,
  title: 'During rollback'
}
const rows = []
const feed = async client => {
  assert.deepEqual(ok(await client.listChanges(0)), {
    items: rows,
    cursor: rows.length,
    more: false
  })
}
let pending
try {
  writeFileSync(queue, '', { flag: 'wx', mode: 0o600 })
  await run(old, false, 'baseline', async client => {
    rows.push(ok(await client.applyMutation(write)))
    await feed(client)
  })
  await run(first, true, 'upgrade', async (client, host) => {
    assert.deepEqual(ok(await client.applyMutation(write)), rows[0])
    rows.push(ok(await client.applyMutation(update)))
    await feed(client)
    const saved = await saveNote(
      host,
      await openNote(host),
      '\u0085Preserve this note\u0085'
    )
    assert.equal(saved.state.pending.note, 'Preserve this note')
    pending = saved.raw
    // vx-bot/NOTE: Commit on the server but leave the original operation pending locally.
    const committed = ok(
      await host.request(JSON.stringify(saved.state.pending))
    )
    assert.equal(committed.version, 1)
    assert.equal(committed.operation, saved.state.pending.operation)
  })
  await run(old, false, 'rollback', async (client, host) => {
    provision(true)
    assert.equal(
      (await client.listChanges(0)).status,
      503,
      'An old server must reject the unsupported policy'
    )
    provision(false)
    assert.deepEqual(ok(await client.applyMutation(update)), rows[1])
    rows.push(ok(await client.applyMutation(after)))
    await feed(client)
    assert.equal((await host.request('')).status, 404)
    await assert.rejects(openNote(host), /unavailable/)
    assert.equal(await host.read(), pending)
  })
  await run(second, true, 'restore', async (client, host) => {
    assert.deepEqual(ok(await client.applyMutation(after)), rows[2])
    await feed(client)
    // vx-bot/NOTE: Check the stored note before a queued create could conceal data loss.
    const prior = ok(await host.request(''))
    assert.deepEqual([prior.version, prior.note], [1, 'Preserve this note'])
    const reopened = await openNote(host)
    assert.equal(reopened.raw, pending)
    const restored = await syncNote(host, reopened)
    assert.equal(restored.state.pending, null)
    assert.deepEqual(restored.state.accepted, {
      version: 1,
      note: 'Preserve this note'
    })
    assert.deepEqual((await openNote(host)).state, restored.state)
  })
  assert.deepEqual(
    rows.map(row => [row.title, row.version]),
    [
      [write.title, 1],
      [update.title, 2],
      [after.title, 3]
    ]
  )
  for (const app of [old, first, second])
    assert.equal(sha256(readFileSync(app.bin)), app.proof.executable)
  const proof = {
    kind: 'local-workspace-recovery',
    previous: old.proof,
    candidate: first.proof,
    repeat: second.proof,
    phases,
    todoChanges: rows.length,
    crmVersionBeforeReplay: 1,
    crmVersion: 1
  }
  const report = JSON.stringify(proof, null, 2) + '\n'
  writeFileSync(join(out, 'passed.json'), report, { flag: 'wx', mode: 0o600 })
  console.log('PASS local service rollback', sha256(report))
} finally {
  rmSync(folder, { recursive: true, force: true })
}
