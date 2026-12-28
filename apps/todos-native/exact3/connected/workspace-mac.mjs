import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { join } from 'node:path'

import { legacyMac } from './legacy.mjs'
import { driver } from './mac-test.mjs'
import { migrate, readDatabase, validate, writeDatabase } from './migrate.mjs'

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
const checkBrowser = async origin => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    page.setDefaultTimeout(18000)
    await page.goto(origin)
    await page.getByTestId('bob-north').click()
    await page.getByTestId('sync').click()
    await expect(page.getByTestId('count')).toHaveText(saved, {
      timeout: 18000
    })
    await expect(page.getByText(privateTitle, { exact: true })).toHaveCount(1)
    await expect(page.getByText(southTitle, { exact: true })).toHaveCount(0)
  } finally {
    await browser.close()
  }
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

  for (const status of [403, 401]) {
    network.afterProof = fixture => fixture.revoke('alice', status)
    const denied = await act(
      'denied-' + status,
      [...north, ...sync],
      [
        'Choose a workspace',
        status === 403
          ? 'Workspace access removed.'
          : 'Session ended. Sign in again.'
      ],
      hidden,
      'signed-out'
    )
    assert.deepEqual(inspect(denied), initial)
  }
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
  await checkBrowser(lab.origin)
  const old = await legacyMac(folder, current, true)
  const restored = readDatabase(old)
  assert.equal(restored.version, 1)
  assert.deepEqual(restored.entries, lost)
  assert.equal(accounts.operations.length, accepted)
  const forward = join(folder, 'forward.sqlite')
  const upgrade = migrate(old, forward, 'upgrade')
  assert.deepEqual(upgrade.entries, lost)
  assert.deepEqual(
    await start(
      forward,
      'locked',
      [],
      ['Choose a workspace'],
      hidden,
      'signed-out'
    ),
    lost
  )
  const final = await start(
    forward,
    'resume',
    [...north, ...sync],
    [privateTitle, saved],
    [southTitle]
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
      [southTitle]
    ),
    final
  )
  assert.deepEqual(accounts.operations.slice(accepted), [id])
  assert.deepEqual(readDatabase(current).entries, lost)
  console.log(
    'PASS Mac private rollback, signed-out restart, same operation retry and browser visibility exactly once'
  )
}
