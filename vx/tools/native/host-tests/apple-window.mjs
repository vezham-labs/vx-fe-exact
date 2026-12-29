import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

import { driver } from '../../../../apps/todos-native/exact3/connected/mac-test.mjs'
import {
  readDatabase,
  validate
} from '../../../../apps/todos-native/exact3/connected/migrate.mjs'
import { withIssuer } from './account-issuer.mjs'
import { dataFolder, storeFile, verifyStores } from './account-stores.mjs'

const form = ['Sign in to Todos', 'Workspace ID', 'Sign in']
const failure = 'Sign-in did not finish. Check your workspace and try again.'
const title = 'Draft for the design team'
const unsaved = 'Private typing'
const hidden = [title, unsaved, 'alba · north', 'Alice · North', 'Bob · North']
const open = space => ['type:workspace:' + space, 'press:sign-in']
const wait = ['wait-for:ready:15000']
const signIn = [...open('north'), ...wait]
const out = ['press:sign-out', 'wait-for:signed-out:15000']
const sync = ['press:sync', 'wait:400', ...wait]

export const exerciseWindow = async (dir, bundle) => {
  await withIssuer(dir, async apple => {
    const { next, checks } = apple
    const start = driver(bundle, dir, { apple })
    const file = storeFile(dir, apple, 'alba')
    const run = (...args) => start(undefined, ...args)
    const snapshot = () => {
      const { entries } = readDatabase(file)
      const row = entries.find(record => record.id === '["alba","north"]')
      assert(row)
      return validate(row)
    }
    const refused = async (name, space, mode = 'ok') => {
      next.mode = mode
      await run(
        name,
        [...open(space), 'wait:380'],
        [failure],
        ['Shared tasks', ...hidden],
        'signed-out'
      )
      assert(!existsSync(dataFolder(dir)))
      apple.verify()
    }
    await run('start', [], form, hidden, 'signed-out')
    assert(!existsSync(dataFolder(dir)))
    await refused('malformed', '../north')
    assert.equal(checks.authorized, 0)
    await refused('cancel', 'north', 'cancel')
    assert.equal(checks.exchanged, 0)
    await refused('not-member', 'unknown')
    await refused('reader', 'south')
    assert.equal(checks.revoked, 2)
    assert.equal(checks.inspected, 2)
    console.log(
      'PASS AppKit rejected malformed workspace, canceled sign-in, absent membership and a reader before opening the editor'
    )

    next.subject = 'subject-03'
    await run(
      'workspace',
      [...open('design-team'), ...wait],
      ['alba · design-team', 'Your list is clear.'],
      hidden
    )
    next.thenSubject = 'subject-02'
    await run(
      'switch-user',
      [
        ...signIn,
        'type:new-todo:' + title,
        'press:add',
        'wait:300',
        ...wait,
        'type:new-todo:' + unsaved,
        ...out,
        ...signIn,
        ...sync
      ],
      ['bob · north', '0 left · 0 queued · revision 0'],
      hidden
    )
    const before = snapshot()
    assert.equal(before.queue.length, 1)
    assert.equal(before.queue[0].title, title)
    assert(!readFileSync(file).includes(unsaved))
    assert.equal(checks.revoked, 3)
    console.log(
      'PASS Go selected each account in the same window and kept the first user’s pending edit and draft out of the second editor'
    )

    next.subject = 'subject-03'
    next.mode = 'short'
    await run(
      'timeout',
      [...signIn, 'wait:2350'],
      ['Session expired. Sign in again.'],
      hidden,
      'signed-out'
    )
    assert.deepEqual(snapshot(), before)
    next.mode = 'ok'
    await run(
      'retry',
      [...signIn, ...sync, ...sync],
      ['alba · north', title, '1 left · 0 queued · revision 1'],
      [unsaved]
    )
    const after = snapshot()
    assert.equal(after.cursor, 1)
    assert.equal(after.queue.length, 0)
    assert.equal(Object.keys(after.rows).length, 1)
    next.subject = 'subject-02'
    await run(
      'readback',
      [...signIn, ...sync],
      ['bob · north', title, '1 left · 0 queued · revision 1'],
      [unsaved, 'alba · north']
    )
    next.mode = 'offline'
    await run(
      'sign-out-offline',
      [...signIn, ...out],
      ['Signed out here. Server sign-out could not be confirmed.'],
      [...hidden, 'bob · north'],
      'signed-out'
    )
    apple.verify()
    verifyStores(dir, apple, [
      ['alba', 'design-team'],
      ['alba', 'north'],
      ['bob', 'north']
    ])
    console.log(
      'PASS AppKit first launch and denied users create no store, three authorized partitions have private schema 2 files'
    )
    console.log(
      'PASS AppKit expired the session, recovered one queued edit after restart, confirmed shared readback and closed locally during a revocation outage'
    )
    console.log('PASS Apple window issuer checks', JSON.stringify(checks))
  })
}
