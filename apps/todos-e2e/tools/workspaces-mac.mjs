import { expect } from '@playwright/test'
import assert from 'node:assert/strict'

export { prepareWorkspaceMac } from '../../../vx/tools/native/workspace-mac.mjs'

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
    session = undefined
    await mac.checkFallback(lab.operations[prior])
    assert.equal(lab.operations.length, prior + 1)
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
    await session?.close()
  }
  mac.checkStorage()
  console.log('PASS three isolated SQLite records retained no ticket')
}
