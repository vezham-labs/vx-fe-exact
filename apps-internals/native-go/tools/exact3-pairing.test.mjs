import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { digest, paired, present } from './exact3/transport.mjs'
import { listenExact3, previewClient, sign } from './pairing.mjs'

test('Exact 3 pairs one project per loopback session and rejects incompatible clients', async t => {
  await assert.rejects(
    listenExact3({
      project: 'todos',
      client: { ...previewClient, protocol: 2 }
    }),
    /Unexpected preview client/
  )
  await assert.rejects(
    listenExact3({ project: 'inventory' }),
    /Unknown Exact 3/
  )
  let ticket
  const service = await listenExact3({
    project: 'todos',
    onInvite: v => {
      ticket = v
    }
  })
  t.after(() => service.close())
  const [project, , id, key] = ticket.code.split('.')
  const nonce = 'b'.repeat(32)
  const attempt = (client, count = 1) =>
    fetch('http://127.0.0.1:' + ticket.port + '/pair', {
      method: 'POST',
      headers: {
        'vx-client': Buffer.from(JSON.stringify(client)).toString('base64'),
        'vx-counter': String(count),
        'vx-revision': '0',
        'vx-request': nonce,
        'vx-proof': sign(key, [id, project, 'pair', count, 0, nonce].join('/'))
      }
    })
  for (const other of [
    { protocol: 2 },
    { exact: 'unreviewed' },
    { target: 'android' }
  ]) {
    assert.equal((await attempt({ ...previewClient, ...other })).status, 412)
  }
  assert.equal((await attempt(previewClient)).status, 200)
  assert.equal((await attempt(previewClient)).status, 409)
  assert.equal((await attempt(previewClient, 2)).status, 403)
  for (const project of ['todos', 'notes']) {
    const packet = { project, generation: 1, plan: 'isolated' }
    const result = await paired(project, packet, async data => data)
    assert.deepEqual(result, packet)
  }
})

test('A rejected preview deletes only its own private payload', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'preview-'))
  const path = join(folder, 'control.preview')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const packet = { project: 'todos', generation: 1 }
  await assert.rejects(
    present(
      folder,
      async (op, cmd) => {
        assert.equal(op, 'vx-preview')
        assert.equal(cmd.digest, digest(readFileSync(path)))
        throw new Error('refused')
      },
      packet
    ),
    /refused/
  )
  assert.throws(() => readFileSync(path), /ENOENT/)
  writeFileSync(path, 'busy')
  await assert.rejects(present(folder, assert.fail, packet), /EEXIST/)
  assert.equal(readFileSync(path, 'utf8'), 'busy')
})
