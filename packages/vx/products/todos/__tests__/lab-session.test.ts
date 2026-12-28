import { afterEach, describe, expect, it, vi } from 'vitest'

import { emptySnapshot, newDraft, saveDraft } from '../src/connected'
import { labProfiles, signInLab } from '../src/lab-session'

const scope = labProfiles[0]
const lease = { ...scope, ttlMs: 1000, ticket: 'f'.repeat(64) }
const page = { cursor: 0, more: false, items: [] }
const response = (data: unknown, status = 200) => ({
  status,
  json: async () => data
})
const start = '/__vx/todos/session'
const feed = '/api/v1/workspaces/north/changes?after=0'
const store = {
  read: async () => emptySnapshot(scope),
  update: async () => undefined
}
describe('local workspace session', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it('binds the issued ticket before opening the account store and denies mismatches', async () => {
    const bad = vi.fn(async () => response({ ...lease, accountId: 'bob' }))
    await expect(signInLab(scope, bad)).rejects.toThrow('Invalid local session')
    await expect(
      signInLab({ accountId: 'alice', workspaceId: 'unknown' }, bad)
    ).rejects.toThrow('Unknown local')
    expect(bad).toHaveBeenCalledTimes(1)
    const send = vi.fn(async (path: string) =>
      response(path === start ? lease : page)
    )
    const user = await signInLab(scope, send)
    expect(send).toHaveBeenCalledWith(
      feed,
      expect.objectContaining({
        headers: {
          authorization: 'Bearer ' + lease.ticket,
          'x-vx-lab': 'todos'
        }
      })
    )
    await expect(
      user.sync({ ...store, read: async () => emptySnapshot(labProfiles[2]) })
    ).rejects.toThrow('mismatch')
    expect(send).toHaveBeenCalledTimes(2)
    await user.close()
    expect(send).toHaveBeenLastCalledWith(start + '/end', expect.anything())
    expect(JSON.stringify(user)).not.toContain(lease.ticket)
  })
  it.each([
    { ...page, cursor: -1 },
    { ...page, cursor: 1 },
    { ...page, more: true },
    { ...page, unknown: 'unexpected' }
  ])('ends the ticket if the first feed page is invalid: %j', async invalid => {
    const send = vi.fn(async (path: string) =>
      response(path === start ? lease : invalid)
    )
    await expect(signInLab(scope, send)).rejects.toThrow('Invalid Todo')
    expect(send.mock.calls.map(([path]) => path)).toEqual([
      start,
      feed,
      start + '/end'
    ])
  })
  it('expires a session before reading queued work', async () => {
    vi.useFakeTimers()
    const session = await signInLab(scope, async path =>
      response(path === start ? lease : page)
    )
    vi.advanceTimersByTime(1000)
    const read = vi.fn(store.read)
    await expect(session.sync({ ...store, read })).rejects.toMatchObject({
      status: 401
    })
    expect(read).not.toHaveBeenCalled()
  })
  it.each([401, 403])('locks a revoked session after HTTP %i', async status => {
    let revoked = false
    const send = vi.fn(async (path: string) =>
      response(path === start ? lease : page, revoked ? status : 200)
    )
    const session = await signInLab(scope, send)
    revoked = true
    await expect(session.sync(store)).rejects.toMatchObject({ status })
    await session.close()
    revoked = false
    const calls = send.mock.calls.length
    await expect(session.sync(store)).rejects.toMatchObject({ status })
    expect(send.mock.calls).toHaveLength(calls)
  })
  it('waits for the old worker and preserves a write when a session ends in flight', async () => {
    const draft = newDraft(scope, crypto.randomUUID(), new Date().toISOString())
    const saved = saveDraft(
      emptySnapshot(scope),
      { ...draft, title: 'Queued' },
      crypto.randomUUID()
    )
    if (saved.status !== 'queued') throw new Error('Cannot seed')
    let accept!: () => void
    const pending = new Promise<void>(resolve => {
      accept = resolve
    })
    let began!: () => void
    const started = new Promise<void>(resolve => {
      began = resolve
    })
    const session = await signInLab(scope, async path => {
      if (path.endsWith('/mutations')) {
        began()
        await pending
        return response({
          resource_id: draft.resourceId,
          title: 'Queued',
          done: false,
          deleted: false,
          version: 1,
          client_created_at: draft.createdAt,
          server_created_at: new Date().toISOString()
        })
      }
      return response(path === start ? lease : page)
    })
    const update = vi.fn(store.update)
    const sync = session.sync({ read: async () => saved.state, update })
    await started
    const close = session.close()
    expect(() => session.assertActive()).toThrow()
    accept()
    await expect(sync).rejects.toMatchObject({ status: 401 })
    await close
    expect(update).not.toHaveBeenCalled()
  })
})
