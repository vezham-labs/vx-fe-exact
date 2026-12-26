import assert from 'node:assert/strict'

import { scenarios } from './connected-scenarios.mjs'

const empty = async (session, state) => {
  assert.equal(state.choose, true, state.message)
  assert.equal(state.identity, '')
  assert.equal(state.pending, 0)
  assert.equal(state.cursor, 0)
  assert.deepEqual(state.items, [])
  assert.deepEqual(state.reviews, [])
  const nodes = await session.tree()
  assert(nodes.some(node => node.props.testId === 'choose'))
  assert(!nodes.some(node => node.props.testId === 'new-todo'))
}

const signIn = async (session, key, label) => {
  const state = await session.act(key)
  assert.equal(state.identity, label, state.message)
  assert.equal(state.choose, false)
  const field = (await session.tree()).find(
    node => node.props.testId === 'new-todo'
  )
  assert(field && !field.props.value, 'Draft leaked into the next session')
  return state
}

export const enterNorth = async (session, state) => {
  await empty(session, state)
  return signIn(session, 'alice-north', 'Alice · North')
}

export const checkTodoReview = async ({
  lab,
  id,
  tap,
  restart,
  props,
  has,
  feed
}) => {
  lab.online(false)
  const removed = await tap('remove-' + id)
  assert.equal(removed.items.length, 0)
  assert.equal(removed.pending, 1)
  assert.equal((await tap('sync')).pending, 1)
  lab.online(true)
  const conflict = await tap('sync')
  assert.equal(conflict.conflicts, 1, conflict.message)
  assert.equal(conflict.pending, 1)
  assert.deepEqual(conflict.items, [])
  assert.equal(conflict.reviews.length, 1)
  const [review] = conflict.reviews
  assert.equal(review.id, id)
  assert.equal(review.local, 'Delete Bring tea (active)')
  assert.equal(review.shared, 'Bring coffee (active)')
  assert.equal(review.version, 4)
  assert(!(await has('empty')))
  assert((await props('local-' + id)).text.includes(review.local))
  assert((await props('shared-' + id)).text.includes(review.shared))
  const reopened = await restart()
  assert.deepEqual(reopened.reviews, conflict.reviews)
  for (const key of ['bob-north', 'alice-south']) {
    assert.deepEqual((await tap('sign-out')).reviews, [])
    const other = await tap(key)
    assert.equal(other.choose, false, other.message)
    assert.deepEqual(other.reviews, [])
    assert(!(await has('discard-' + id)))
  }
  await tap('sign-out')
  assert.deepEqual((await tap('alice-north')).reviews, conflict.reviews)
  const count = lab.operations.length
  const kept = await tap('discard-' + id)
  assert.equal(kept.pending, 0)
  assert.equal(kept.conflicts, 0)
  assert.equal(kept.items[0].title, 'Bring coffee')
  assert(!(await has('discard-' + id)))
  assert.equal(lab.operations.length, count)
  assert.equal((await feed()).cursor, 4)
}

export const checkWorkspaceChanges = async (session, lab, record) => {
  const type = text => session.act('new-todo', { op: 'type', text })
  const sync = () => session.act('sync')
  const leave = async () => empty(session, await session.act('sign-out'))
  const titles = state => state.items.map(row => row.title)
  const north = 'Private pending edit'
  const south = 'South only'
  lab.online(false)
  await type(north)
  assert.equal((await session.act('add')).pending, 1)
  await type('Draft for North')
  await leave()
  const unavailable = await session.act('alice-north')
  await empty(session, unavailable)
  assert.match(unavailable.message, /Unable to open/)
  lab.online(true)
  const other = await signIn(session, 'alice-south', 'Alice · South')
  assert.equal(other.cursor, 0)
  assert.equal(other.pending, 0)
  assert.deepEqual(other.items, [])
  await type(south)
  assert.equal((await session.act('add')).pending, 1)
  const uploaded = await sync()
  assert.deepEqual(titles(uploaded), [south])
  assert.equal(uploaded.cursor, 1)
  assert.equal(uploaded.pending, 0)
  await leave()
  const member = await signIn(session, 'bob-north', 'Bob · North')
  assert.equal(member.cursor, 0)
  assert.equal(member.pending, 0)
  assert.deepEqual(member.items, [])
  const before = await sync()
  assert.deepEqual(before.items, [])
  assert.equal(before.cursor, 5)
  record(scenarios.todos.switches)
  lab.revoke('bob', 403)
  const revoked = await sync()
  await empty(session, revoked)
  assert.match(revoked.message, /denied/)
  const restored = await signIn(session, 'alice-north', 'Alice · North')
  assert.deepEqual(titles(restored), [north])
  assert.equal(restored.pending, 1)
  assert.equal(restored.cursor, 5)
  const sent = await sync()
  assert.equal(sent.pending, 0)
  assert.equal(sent.cursor, 6)
  assert.equal(lab.operations.length, 8)
  assert.equal(
    new Set(lab.operations).size,
    7,
    'Only the lost response can repeat an operation ID'
  )
  await leave()
  await signIn(session, 'bob-north', 'Bob · North')
  const received = await sync()
  assert.deepEqual(titles(received), [north])
  assert.equal(received.cursor, 6)
  record(scenarios.todos.membership)
  lab.revoke('bob', 401)
  await empty(session, await sync())
  lab.lifetime(60000)
  const last = await signIn(session, 'alice-south', 'Alice · South')
  assert.deepEqual(titles(last), [south])
  const { clock } = await session.ask({ op: 'clock', data: true })
  assert(Number.isFinite(clock))
  await session.ask({ op: 'clock', to: clock + 60001 })
  const expired = await session.read()
  await empty(session, expired)
  assert.match(expired.message, /expired/)
  record(scenarios.todos.expiry)
}
