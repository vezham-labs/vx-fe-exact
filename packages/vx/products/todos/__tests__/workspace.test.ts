import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type TodoSnapshot,
  emptySnapshot,
  newDraft,
  saveDraft,
  workspaceService,
  workspaceSync
} from '../src/connected'
import { todoWorkspaceClient } from '../src/generated/workspace.generated'

const scope = { accountId: 'alex', workspaceId: 'team' }
const page = { cursor: 0, more: false, items: [] }
const reply = (status: number, data: unknown = page) => ({
  status,
  json: async () => data
})
const clientFor = (send: () => Promise<ReturnType<typeof reply>>) =>
  todoWorkspaceClient(scope.workspaceId, { accountId: scope.accountId, send })
const expires = Date.parse('2030-01-02T00:00:00Z')
const storeFor = (current = emptySnapshot(scope)) => ({
  read: async () => current,
  update: async (transform: (state: TodoSnapshot) => TodoSnapshot) => {
    current = transform(current)
  }
})

describe('Workspace session', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('rejects another account in the same workspace before dispatch', () => {
    const send = vi.fn(async () => reply(200))
    const client = clientFor(send)
    expect(() =>
      workspaceService({ ...scope, accountId: 'pat' }, client)
    ).toThrow('Mismatched')
    expect(() => todoWorkspaceClient('team', { accountId: ' ', send })).toThrow(
      'Missing account'
    )
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses expired credentials before reading the queue or sending a request', async () => {
    vi.useFakeTimers().setSystemTime(expires)
    const send = vi.fn(async () => reply(200))
    const store = storeFor()
    const read = vi.spyOn(store, 'read')
    const worker = workspaceSync(store, scope, clientFor(send), expires)
    await expect(worker.sync()).rejects.toMatchObject({ status: 401 })
    vi.setSystemTime(expires - 1)
    await expect(worker.sync()).rejects.toMatchObject({ status: 401 })
    expect(read).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('rejects a receipt at expiry and leaves the operation in its original queue', async () => {
    vi.useFakeTimers().setSystemTime(expires - 1)
    const draft = newDraft(
      scope,
      '00000000-0000-4000-8000-000000000001',
      new Date().toISOString()
    )
    const change = saveDraft(
      emptySnapshot(scope),
      { ...draft, title: 'Company trip' },
      '00000000-0000-4000-8000-000000000002'
    )
    if (change.status !== 'queued') throw new Error('Expected a queued edit')
    const store = storeFor(change.state)
    const worker = workspaceSync(
      store,
      scope,
      clientFor(async () => {
        vi.setSystemTime(expires)
        return reply(200, change.state.queue[0])
      }),
      expires
    )
    await expect(worker.sync()).rejects.toMatchObject({ status: 401 })
    expect(await store.read()).toBe(change.state)
  })

  it.each([401, 403])(
    'stops after HTTP %s, while temporary failures stay retryable',
    async status => {
      const send = vi
        .fn(async () => reply(status))
        .mockResolvedValueOnce(reply(503))
      const worker = workspaceSync(
        storeFor(),
        scope,
        clientFor(send),
        Date.now() + 60000
      )
      await expect(worker.sync()).rejects.toThrow('unavailable')
      await expect(worker.sync()).rejects.toMatchObject({ status })
      await expect(worker.sync()).rejects.toMatchObject({ status })
      expect(send).toHaveBeenCalledTimes(2)
    }
  )

  it('coalesces concurrent calls and waits for an in-flight page before switching', async () => {
    let resume!: () => void
    const blocked = new Promise<void>(resolve => {
      resume = resolve
    })
    let mark!: () => void
    const started = new Promise<void>(resolve => {
      mark = resolve
    })
    const send = vi.fn(async () => {
      mark()
      await blocked
      return reply(200)
    })
    const store = storeFor()
    const update = vi.spyOn(store, 'update')
    const worker = workspaceSync(
      store,
      scope,
      clientFor(send),
      Date.now() + 60000
    )
    const flight = worker.sync()
    expect(worker.sync()).toBe(flight)
    await started
    const drained = vi.fn()
    const closed = worker.close().then(drained)
    await expect(worker.sync()).rejects.toThrow('session has ended')
    expect(drained).not.toHaveBeenCalled()
    resume()
    await expect(flight).rejects.toThrow('session has ended')
    await closed
    expect(drained).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledOnce()
  })
})
