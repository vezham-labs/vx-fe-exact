import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { workerCommand } from './preview-cli.mjs'
import { home, pin } from './previews.mjs'
import { changes, describe, workspace } from './sync.mjs'

test('sync only transmits declared source deltas and keeps workspaces independent', t => {
  const meta = describe('todos'),
    original = changes('todos')
  const a = workspace(meta),
    b = workspace(meta)
  t.after(() => {
    a.close()
    b.close()
  })
  for (const w of [a, b]) w.apply({ ...original, revision: 1 })
  assert.notEqual(a.source, b.source)
  assert.deepEqual(Object.keys(original.files), ['contract', 'data', 'rules'])
  writeFileSync(join(a.source, '.env'), 'secret')
  assert.equal(changes('todos', a.source, original.digests), null)
  writeFileSync(join(a.source, 'app.contract'), 'change')
  const update = changes('todos', a.source, original.digests)
  assert.deepEqual(Object.keys(update.files), ['contract'])
  assert.notEqual(
    readFileSync(join(b.source, 'app.contract'), 'utf8'),
    'change'
  )
  assert.throws(() => b.apply({ ...update, revision: 3 }))
  b.apply({ ...update, revision: 2 })
  assert.equal(readFileSync(join(b.source, 'app.contract'), 'utf8'), 'change')
  assert(!existsSync(join(b.source, '.env')))
  assert.throws(() => b.apply({ ...update, revision: 2 }))
  unlinkSync(join(a.source, 'app.contract'))
  symlinkSync(join(a.source, '.env'), join(a.source, 'app.contract'))
  assert.throws(() => changes('todos', a.source))
  a.close()
  assert(!existsSync(a.source))
  assert(existsSync(b.source))
})

test('worker refuses unknown projects, native mismatches, paths and modified content before writing', t => {
  const meta = describe('inventory')
  assert.throws(() => workspace({ ...meta, project: 'unregistered' }))
  assert.throws(() => workspace({ ...meta, exact: 'unreviewed' }))
  assert.throws(() => workspace({ ...meta, config: [] }))
  const w = workspace(meta)
  t.after(() => w.close())
  const packet = { revision: 1, ...changes('inventory') }
  for (const override of [
    { '../data': 'invalid' },
    { rules: 'invalid' },
    { data: 'invalid' }
  ]) {
    assert.throws(() =>
      w.apply({ ...packet, files: { ...packet.files, ...override } })
    )
    assert(!existsSync(join(w.source, 'app.contract')))
  }
  w.apply(packet)
  assert.equal(changes('inventory', w.source, packet.digests), null)
})

test('CLI starts locally by default and restricts worker commands and credentials', () => {
  const env = {
    PATH: '/bin',
    GH_TOKEN: 'secret',
    SSH_AUTH_SOCK: '/path',
    VX_PREVIEW_TLS_KEY: '/worker/key',
    VX_PREVIEW_PROJECT: 'todos'
  }
  const local = workerCommand(undefined, env)
  assert.equal(local.cmd, process.execPath)
  assert.equal(local.args.at(-1), '--local')
  assert.deepEqual(local.env, {
    PATH: '/bin',
    VX_PREVIEW_TLS_KEY: '/worker/key'
  })
  const remote = workerCommand('private-worker', env)
  assert.equal(remote.cmd, 'ssh')
  assert.deepEqual(remote.args.slice(-2), [
    'private-worker',
    'vx-native-worker'
  ])
  for (const flag of [
    'BatchMode=yes',
    'StrictHostKeyChecking=yes',
    'ForwardAgent=no',
    'ClearAllForwardings=yes'
  ])
    assert(remote.args.includes(flag))
  assert.deepEqual(remote.env, { PATH: '/bin', SSH_AUTH_SOCK: '/path' })
  for (const alias of [
    '-unsafe',
    'host /some/path',
    'user@host',
    'extra; command',
    'a\nb'
  ])
    assert.throws(() => workerCommand(alias, env))
})

test('worker checks server-side project access before accepting sources', t => {
  const area = workspace(describe('inventory'))
  t.after(() => area.close())
  const path = join(area.source, 'client.json')
  const verify = (project, extra = {}, args = []) =>
    spawnSync(process.execPath, [join(home, 'tools/workspace.mjs'), ...args], {
      env: { VX_PREVIEW_CLIENT: path, VX_PREVIEW_PROJECT: 'todos', ...extra },
      input: JSON.stringify(describe(project)) + '\n',
      encoding: 'utf8',
      timeout: 5000
    })
  const client = {
    protocol: 2,
    target: 'aarch64-apple-ios',
    bundle: 'app.vezham.native.go',
    exact: pin,
    compatibilityId: '1'.repeat(32)
  }
  writeFileSync(path, JSON.stringify(client))
  assert.equal(verify('todos').status, 1)
  writeFileSync(
    path,
    JSON.stringify({ ...client, httpsHost: 'worker.example.test' })
  )
  for (const denied of [
    verify('inventory'),
    verify('todos', { VX_PREVIEW_PROJECT: '' }),
    verify('todos', {}, ['--local'])
  ]) {
    assert.equal(denied.status, 1)
    assert.equal(denied.stdout, '')
  }
  const permitted = verify('todos')
  assert.equal(permitted.status, 0, permitted.stderr)
  assert.deepEqual(JSON.parse(permitted.stdout), {
    type: 'ready',
    project: 'todos'
  })
})
