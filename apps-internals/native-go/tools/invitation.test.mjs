import assert from 'node:assert/strict'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { showInvitation } from './worker.mjs'

const ticket = letter => {
  const id = letter.repeat(32)
  return {
    project: 'todos',
    port: 53001,
    id,
    code: 'todos.53001.' + id + '.' + 'f'.repeat(64),
    invitation: 'vxnativego://pair/todos?port=53001&id=' + id
  }
}
test('a delayed QR task cannot recreate a paired invitation or replace the new one', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-invitation-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const jobs = [],
    logs = []
  const options = {
    render: (command, args, env, callback) => {
      assert.equal(command, 'swift')
      assert(!args.join(' ').includes('f'.repeat(64)))
      jobs.push({
        signal: env.signal,
        finish: () => {
          writeFileSync(args[2], args[1])
          callback(null)
        }
      })
    },
    log: (...args) => logs.push(args.join(' '))
  }
  const first = ticket('a'),
    second = ticket('b')
  const clear = showInvitation(first, dir, options)
  const path = join(dir, 'pair.txt'),
    qr = join(dir, 'invite.png')
  assert.equal(statSync(path).mode & 0o077, 0)
  clear()
  assert(jobs[0].signal.aborted)
  assert(!existsSync(path))
  const retire = showInvitation(second, dir, options)
  jobs[1].finish()
  jobs[0].finish()
  clear()
  assert.equal(readFileSync(qr, 'utf8'), second.invitation)
  assert.equal(readFileSync(path, 'utf8'), second.code)
  assert.equal(logs.filter(s => s.startsWith('QR invitation')).length, 1)
  assert(!logs.join(' ').includes('f'.repeat(64)))
  retire()
  assert.deepEqual(readdirSync(dir), [])
  for (const change of [
    { invitation: 'https://example.invalid' },
    { project: 'inventory' },
    { port: 1 },
    { code: first.code },
    { id: '../unsafe' }
  ])
    assert.throws(
      () => showInvitation({ ...second, ...change }, dir, options),
      /Invalid preview invitation/
    )
  assert.deepEqual(readdirSync(dir), [])
})
