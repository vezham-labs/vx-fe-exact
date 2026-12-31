import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { startLab } from './go.mjs'
import { save, sync, visitApp, wait } from './mac-probe.mjs'

const base = mkdtempSync(join(tmpdir(), 'vx-crm-test-'))
const profile = join(base, 'app')
const lab = await startLab(base)
let launches = 0
const visit = async (label, steps, visible, hidden = [], space = 'north') => {
  lab.lease(profile, space)
  await visitApp(base, label, steps, visible, hidden)
  launches++
}
const other = async (base, note) =>
  await lab.note('bob', { base, note, operation: randomUUID() })
try {
  await visit('offline', save('Send quote'), ['Send quote', 'Revision 0'])
  await visit('restart', [wait('sync')], ['Send quote'])
  await other(0, 'Staff edit')
  await visit(
    'conflict',
    [...sync, wait('remote')],
    ['Staff edit', 'Send quote']
  )
  await visit(
    'remote',
    [wait('theirs'), 'press:theirs', wait('draft')],
    ['Staff edit', 'Revision 1'],
    ['Send quote']
  )
  await visit('queued', save('Keep this'), ['Keep this'])
  await other(1, 'Newer revision')
  await visit(
    'mine',
    [...sync, wait('mine'), 'press:mine', wait('sync')],
    ['Keep this', 'Revision 2']
  )
  lab.rights('reader')
  await visit(
    'reader',
    [wait('reader')],
    ['Newer revision'],
    ['Keep this', 'Save offline', 'Sync']
  )
  lab.rights('')
  await visit('revoked', [wait('denied')], [], ['Keep this', 'Newer revision'])
  lab.rights()
  await visit(
    'other',
    [wait('reader')],
    ['Revision 0'],
    ['Keep this', 'Newer revision'],
    'south'
  )
  await visit('commit', [...sync, wait('draft')], ['Keep this', 'Revision 3'])
  await visit('restore', [wait('draft')], ['Keep this', 'Revision 3'])
  // vx-bot/NOTE: Let the server accept Alice's durable edit while the client
  // is stopped. Her queue still contains the ID when Bob writes revision 5.
  await visit('pending-replay', save('First follow-up'), ['First follow-up'])
  const stored = join(profile, 'alice.north.1.json')
  const { pending } = JSON.parse(readFileSync(stored, 'utf8'))
  assert.equal(pending.base, 3)
  assert.equal((await lab.note('alice', pending)).version, 4)
  await other(4, 'Confirmed meeting')
  await visit(
    'delayed-receipt',
    [...sync, wait('draft')],
    ['Confirmed meeting', 'Revision 5'],
    ['First follow-up']
  )
  await visit('latest', [wait('draft')], ['Confirmed meeting', 'Revision 5'])
  assert.equal(JSON.parse(readFileSync(stored, 'utf8')).pending, null)
  const final = await lab.note('bob')
  assert.equal(final.note, 'Confirmed meeting')
  assert.equal(final.version, 5)
  console.log(
    'PASS AppKit and Go',
    launches,
    'launches, revision',
    final.version
  )
} finally {
  await lab.stop()
  rmSync(base, { recursive: true, force: true })
}
