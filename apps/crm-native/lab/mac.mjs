import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

import { startLab } from './go.mjs'

const base = mkdtempSync(join(tmpdir(), 'vx-crm-test-'))
const run = promisify(execFile)
const binary = join(resolve(process.argv[2]), 'Contents/MacOS/CRMNotesLab')
const profile = join(base, 'app')
const lab = await startLab(base)
let launches = 0
const visit = async (label, steps, visible, hidden = [], space = 'north') => {
  lab.lease(profile, space)
  const path = join(base, label + '.json')
  await run(
    binary,
    [
      '--exact-background',
      '--exact-settings-dir',
      join(base, 'settings'),
      '--exact-probe',
      path,
      '--exact-exit-after-probe',
      '--exact-script',
      steps.join(';')
    ],
    {
      env: {
        PATH: process.env.PATH,
        HOME: base,
        TMPDIR: base,
        VX_CRM_LAB: profile,
        EXACT_FEEDBACK: '0'
      },
      timeout: 60000
    }
  )
  const report = JSON.parse(readFileSync(path, 'utf8'))
  assert.deepEqual(
    report.script.missed,
    [],
    label + ' ' + JSON.stringify(report.texts)
  )
  assert.equal(report.script.steps, steps.length)
  if (report.transport) assert.deepEqual(report.transport.violations, [])
  assert(Array.isArray(report.texts), label + ' missing AppKit text list')
  const texts = new Set(report.texts)
  for (const text of visible)
    assert(texts.has(text), label + ' ' + JSON.stringify(report.texts))
  for (const text of hidden)
    assert(!texts.has(text), label + ' unexpected visible text')
  assert.doesNotMatch(JSON.stringify(report.texts), /Bearer |[a-f0-9]{64}/i)
  console.log('PASS', label, steps.length)
  launches++
}
const wait = key => 'wait-for:' + key + ':12000'
const save = value => [
  wait('draft'),
  'type:draft:' + value,
  'press:save',
  wait('sync')
]
const sync = [wait('sync'), 'press:sync']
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
