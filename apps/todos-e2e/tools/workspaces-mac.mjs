import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import {
  bakeMacPlan,
  macSession
} from '../../../vx/tools/native/connected-mac.mjs'

const input = key => {
  const path = process.env[key]
  assert(path && isAbsolute(path), 'Set ' + key + ' to a trusted absolute path')
  return realpathSync(path)
}
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const digest = path =>
  createHash('sha256').update(readFileSync(path)).digest('hex')

export const prepareWorkspaceMac = folder => {
  const app = input('TODO_RESTORE_MAC')
  const baker = input('TODO_MAC_BAKER')
  execFileSync('codesign', ['--verify', '--strict', '--deep', app])
  const receipt = json(join(app, 'Contents/Resources/receipt.json'))
  const id = 'app.vezham.todos.lab'
  assert.equal(receipt.app.id, id)
  assert.equal(receipt.platform, 'macos')
  assert.equal(receipt.target, 'aarch64-apple-darwin')
  assert.equal(receipt.build.trust, 'development')
  const api = receipt.build.backendOrigin
  assert.match(api, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/)
  const port = Number(new URL(api).port)
  assert(port >= 1024 && port <= 65535)
  const grants = 'sqlite.open app:/data/connected.db\nnet.fetch ' + api
  assert.equal(receipt.build.compat.inputs.grantCeiling, grants)
  const out = bakeMacPlan({ api, folder, baker, workspaces: true })
  const meta = json(join(out, 'app.module.json'))
  assert.equal(meta.appId, id)
  assert.equal(meta.grants, grants)
  assert.equal(meta.backendOrigin, api)
  const plan = join(out, 'app.plan')
  assert.equal(digest(plan), meta.plan.sha256)
  assert.equal(digest(join(out, 'app.hbc')), meta.module.sha256)
  console.log('Mac workspace payload', meta.plan.sha256, meta.module.sha256)
  const name = 'pilot'
  const start = first => macSession({ app, folder, name, plan, first })
  const checkStorage = () => {
    const file = join(
      realpathSync(folder),
      'Library/Caches/exact',
      id,
      'agent',
      name,
      'data/connected.db'
    )
    assert.equal(realpathSync(file), file)
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      const rows = db.prepare('SELECT id,body FROM snapshots ORDER BY id').all()
      assert.equal(rows.length, 3)
      for (const row of rows) {
        const state = JSON.parse(row.body)
        const { accountId, workspaceId } = state.scope
        assert.equal(row.id, JSON.stringify([accountId, workspaceId]))
        assert.equal(state.queue.length, 0)
        assert(!/ticket|Bearer |[a-f0-9]{64}/.test(row.body))
      }
    } finally {
      db.close()
    }
  }
  return { port, start, checkStorage }
}

const titles = snapshot => snapshot.items.map(row => row.title).sort()
export const verifyWorkspaceMac = async (mac, lab, web) => {
  let session = await mac.start(true)
  const act = (key, event) => session.act(key, event)
  const sync = () => act('sync')
  const signIn = async (profile, label) => {
    const state = await act(profile)
    assert.equal(state.identity, label, state.message)
    assert.equal(state.choose, false)
    return state
  }
  const signedOut = async state => {
    assert(state.choose, state.message)
    assert.deepEqual(titles(state), [])
    assert.equal(state.identity, '')
    assert.equal(state.pending, 0)
    assert(
      !(await session.tree()).some(node => node.props.testId === 'new-todo')
    )
  }
  const leave = async () => signedOut(await act('sign-out'))
  const type = text => act('new-todo', { op: 'type', text })
  try {
    await signedOut(await session.read())
    await signIn('alice-north', 'Alice · North')
    const shared = await sync()
    assert.deepEqual(titles(shared), ['Private queue'], shared.message)
    lab.online(false)
    await type('Mac offline')
    assert.equal((await act('add')).pending, 1)
    assert.equal((await sync()).pending, 1)
    await type('Unsaved local draft')
    await leave()
    lab.online(true)
    await signIn('alice-south', 'Alice · South')
    const input = (await session.tree()).find(
      node => node.props.testId === 'new-todo'
    )
    assert(input)
    assert(!input.props.value)
    assert.deepEqual(titles(await sync()), ['South work'])
    await leave()
    const other = await signIn('bob-north', 'Bob · North')
    assert.deepEqual(titles(other), [])
    assert.deepEqual(titles(await sync()), ['Private queue'])
    lab.revoke('bob', 403)
    const revoked = await sync()
    await signedOut(revoked)
    assert.match(revoked.message, /denied/)
    console.log(
      'PASS macOS isolated two accounts and two workspaces, cleared drafts and stopped on 403'
    )
    assert.equal((await signIn('alice-north', 'Alice · North')).pending, 1)
    const prior = lab.operations.length
    lab.dropNext()
    assert.equal((await sync()).pending, 1)
    await session.close()
    session = await mac.start(false)
    await signedOut(await session.read())
    const restored = await signIn('alice-north', 'Alice · North')
    assert.equal(restored.pending, 1)
    const done = await sync()
    assert.equal(done.pending, 0, done.message)
    assert.equal(done.cursor, 2)
    assert.equal(lab.operations.length, prior + 2)
    assert.equal(lab.operations[prior], lab.operations[prior + 1])
    await web.enter('Bob · North')
    await expect(web.task('Mac offline')).toHaveCount(1)
    await expect(web.task('South work')).toHaveCount(0)
    await web.leave()
    console.log(
      'PASS macOS replay after restart reached Chromium exactly once under a second account'
    )
    lab.revoke('alice', 401)
    await signedOut(await sync())
    lab.lifetime(60000)
    await signIn('alice-south', 'Alice · South')
    const expired = await session.advance(60001)
    await signedOut(expired)
    assert.match(expired.message, /expired/)
    console.log(
      'PASS macOS stopped on 401 and removed the expired session on the Contract clock'
    )
  } finally {
    await session.close()
  }
  mac.checkStorage()
  console.log('PASS three isolated SQLite records retained no ticket')
}
