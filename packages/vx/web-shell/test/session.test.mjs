import assert from 'node:assert/strict'
import { test } from 'node:test'

import { accountSession } from '../src/session.ts'

const login = 'a'.repeat(32)
const reply = (extra = {}, status = 200) =>
  Response.json(
    { state: 'signed-in', subject: 'alice', error: '' },
    {
      status,
      headers: {
        'Cache-Control': 'private, no-store',
        'Exact-Login': login,
        'Vx-Session-Remaining-Ms': '60000',
        'Vx-Workspace-Role': 'editor',
        ...extra
      }
    }
  )

const fixture = (t, send) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://example.invalid' } }
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else delete globalThis.window
  })
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', send)
  return {
    open: () =>
      accountSession(controller.signal, 'north', () => Error('access')),
    controller
  }
}

test('a stale generation, cached response or unexpected permission cannot feed the editor', async t => {
  const answers = [
    reply(),
    reply({ 'Exact-Login': 'b'.repeat(32) }),
    reply({ 'Cache-Control': 'public' })
  ]
  const { open } = fixture(t, async (_url, init) => {
    assert.equal(init.mode, 'same-origin')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    return answers.shift()
  })
  const account = await open()
  assert.equal(account.role(reply()), 'editor')
  for (const role of ['reader', 'owner', '']) {
    assert.throws(
      () => account.role(reply({ 'Vx-Workspace-Role': role }), 'editor'),
      /access/
    )
  }
  for (let i = 0; i < 2; i++)
    await assert.rejects(account.request('/api/v1/data'), /access/)
  assert.equal(answers.length, 0)
})

test('an expired login refuses a queued mutation before fetch', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  let calls = 0
  const { open } = fixture(t, async () => {
    calls++
    return reply()
  })
  const account = await open()
  t.mock.timers.tick(60000)
  await assert.rejects(account.request('/api/v1/data', '{}'), /access/)
  assert.equal(calls, 1)
})

test('a response already in flight cannot outlive its workspace', async t => {
  const { open, controller } = fixture(t, async url => {
    if (url.pathname.startsWith('/api')) controller.abort()
    return reply()
  })
  const account = await open()
  await assert.rejects(account.request('/api/v1/data'), /access/)
  assert.equal(account.active(), false)
})
