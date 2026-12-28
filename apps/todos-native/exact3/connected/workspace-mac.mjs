import assert from 'node:assert/strict'
import { join } from 'node:path'

import { recoverInterrupted } from './interrupted.mjs'
import { legacyMac } from './legacy.mjs'
import { driver } from './mac-test.mjs'
import { readDatabase, validate, writeDatabase } from './migrate.mjs'
import { confirmCreations } from './recovery.mjs'
import { browserDraft, scope } from './workspace-web.mjs'

const browserTitle = 'Offline in browser'
const privateTitle = 'Private on Mac'
const southTitle = 'Mac south'
const open = user => ['press:' + user, 'wait-for:ready:15000']
const north = open('alice-north')
const south = open('alice-south')
const bob = open('bob-north')
const save = text => [
  'type:new-todo:' + text,
  'press:add',
  'wait:350',
  'wait-for:ready:15000'
]
const sync = ['press:sync', 'wait:550']
const out = ['press:sign-out', 'wait-for:signed-out:15000']
const first = '1 left · 1 queued · revision 0'
const saved = '1 left · 0 queued · revision 1'
const hidden = [privateTitle, southTitle, 'Never transfer']
const inspect = rows => {
  for (const entry of rows)
    assert.doesNotMatch(
      entry.body,
      /"ticket"|"epoch"|"authorization"|[0-9a-f]{64}/i
    )
  const row = rows.find(x => x.id === '["alice","north"]')
  assert(row)
  return validate(row)
}
export const workspaceMac = async (folder, lab, app, releaseLog) => {
  const { accounts, network } = lab
  const start = driver(app, folder, lab, releaseLog)
  const current = join(folder, 'workspaces.sqlite')
  const act = (...args) => start(current, ...args)
  writeDatabase(current, [])
  network.afterProof = fixture => fixture.online(false)
  const initial = inspect(
    await act(
      'north-offline',
      [...north, ...save(privateTitle), ...sync],
      [privateTitle, first, 'Sync unavailable. Changes remain on this device.']
    )
  )
  assert.equal(initial.queue.length, 1)
  assert.equal(accounts.operations.length, 0)
  accounts.online(true)
  const served = accounts.invalidateNextFirstPage()
  const refused = await act(
    'invalid-proof',
    ['press:alice-north'],
    ['Choose a workspace', 'Unable to open this workspace.'],
    hidden,
    'signed-out'
  )
  served()
  assert.deepEqual(inspect(refused), initial)
  assert.equal(accounts.operations.length, 0)
  const switched = await act(
    'switch',
    [...north, 'type:new-todo:Never transfer', ...out, ...bob, ...sync],
    ['Bob · North', '0 left · 0 queued · revision 0'],
    hidden
  )
  assert.deepEqual(inspect(switched), initial)
  assert.equal(accounts.operations.length, 0)
  await act(
    'south',
    [...south, ...save(southTitle), ...sync],
    ['Alice · South', southTitle, saved],
    [privateTitle]
  )
  assert.equal(accounts.operations.length, 1)

  const checkDenial = async (status, message) => {
    network.afterProof = fixture => fixture.revoke('alice', status)
    const denied = await act(
      'denied-' + status,
      [...north, ...sync],
      ['Choose a workspace', message],
      hidden,
      'signed-out'
    )
    assert.deepEqual(inspect(denied), initial)
  }
  // vx-bot/NOTE: Each check consumes the next proof callback for the same account and SQLite queue.
  await checkDenial(403, 'Workspace access removed.')
  await checkDenial(401, 'Session ended. Sign in again.')
  accounts.lifetime(3000)
  const expired = await act(
    'deadline',
    [...north, 'wait:3300'],
    ['Choose a workspace', 'Session expired. Sign in again.'],
    hidden,
    'signed-out'
  )
  accounts.lifetime(300000)
  assert.deepEqual(inspect(expired), initial)
  console.log(
    'PASS Mac account switch, workspace isolation, 403, 401 and automatic expiry'
  )

  accounts.dropNext()
  const lost = await act(
    'unconfirmed',
    [...north, ...sync],
    [privateTitle, first, 'Sync unavailable. Changes remain on this device.'],
    [southTitle]
  )
  assert.deepEqual(inspect(lost), initial)
  const accepted = accounts.operations.length
  const id = initial.queue[0].operation_id
  assert.equal(accounts.operations.at(-1), id)
  const transfer = await browserDraft(
    lab.origin,
    lost,
    privateTitle,
    southTitle,
    browserTitle
  )
  const pending = scope(transfer, 'bob', 'north')
  const draft = pending.queue[0]
  assert.notEqual(draft.operation_id, id)
  assert.equal(accounts.operations.length, accepted)
  const imported = join(folder, 'from-web.sqlite')
  writeDatabase(imported, transfer)
  const old = await legacyMac(folder, imported, true)
  const restored = readDatabase(old)
  assert.equal(restored.version, 1)
  assert.deepEqual(restored.entries, transfer)
  assert.equal(accounts.operations.length, accepted)
  const forward = join(folder, 'forward.sqlite')
  const upgrade = recoverInterrupted(old, forward, 'upgrade')
  assert.deepEqual(upgrade.entries, transfer)
  assert.deepEqual(
    await start(
      forward,
      'locked',
      [],
      ['Choose a workspace'],
      [...hidden, browserTitle],
      'signed-out'
    ),
    transfer
  )
  const final = await start(
    forward,
    'resume',
    [...north, ...sync],
    [privateTitle, saved],
    [southTitle, browserTitle]
  )
  const state = inspect(final)
  assert.equal(state.queue.length, 0)
  assert.equal(state.cursor, 1)
  assert.equal(Object.values(state.rows).length, 1)
  assert.equal(Object.values(state.rows)[0].operationId, id)
  assert.deepEqual(
    await start(
      forward,
      'restart',
      [...north, ...sync],
      [privateTitle, saved],
      [southTitle, browserTitle]
    ),
    final
  )
  assert.deepEqual(accounts.operations.slice(accepted), [id])
  assert.deepEqual(readDatabase(current).entries, lost)
  assert.deepEqual(scope(final, 'bob', 'north'), pending)
  console.log(
    'PASS Mac private rollback, signed-out restart, same operation retry and browser visibility exactly once'
  )

  const resumeBob = label =>
    start(
      forward,
      label,
      [...bob, ...sync],
      [
        'Bob · North',
        privateTitle,
        browserTitle,
        '2 left · 0 queued · revision 2'
      ],
      [southTitle]
    )
  const next = await resumeBob('browser-resume')
  const shared = scope(next, 'bob', 'north')
  assert.deepEqual(shared.queue, [])
  assert.deepEqual(shared.blocked, {})
  assert.equal(shared.cursor, 2)
  assert.equal(shared.rows[draft.resource_id].operationId, draft.operation_id)
  assert.equal(shared.rows[draft.resource_id].row.title, browserTitle)
  for (const workspace of ['north', 'south'])
    assert.deepEqual(
      scope(next, 'alice', workspace),
      scope(final, 'alice', workspace)
    )
  assert.deepEqual(await resumeBob('browser-restart'), next)
  assert.deepEqual(accounts.operations.slice(accepted), [
    id,
    draft.operation_id
  ])
  confirmCreations(folder, [
    { edit: initial.queue[0], owner: state },
    { edit: draft, owner: shared }
  ])
  const firstTask = initial.queue[0].resource_id
  assert.deepEqual(shared.rows[firstTask].row, state.rows[firstTask].row)
  assert.deepEqual(readDatabase(imported).entries, transfer)
  assert.deepEqual(readDatabase(old), restored)
  console.log(
    'PASS Mac to web to Mac, both queues survived SQLite rollback and only their owners replayed them'
  )
}
