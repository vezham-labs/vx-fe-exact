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

const pending = () => {
  const draft = newDraft(
    scope,
    crypto.randomUUID(),
    '2026-03-01T05:30:00+05:30'
  )
  const title = 'Company trip 😄'
  const change = saveDraft(
    emptySnapshot(scope),
    { ...draft, title },
    crypto.randomUUID()
  )
  if (change.status !== 'queued') throw new Error('Expected a queued edit')
  const row = {
    resource_id: draft.resourceId,
    title,
    done: false,
    deleted: false,
    version: 1,
    client_created_at: draft.createdAt,
    server_created_at: '2026-03-01T00:00:00.342345634Z'
  }
  return { state: change.state, row }
}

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

  it('validates every response before admitting a page to the store', async () => {
    const { row } = pending()
    const open = async (items: unknown[], cursor = 1) =>
      workspaceService(
        scope,
        clientFor(async () => reply(200, { ...page, items, cursor }))
      ).changes(scope, 0)
    for (const invalid of [
      { ...row, server_created_at: undefined },
      { ...row, server_created_at: '2026-03-01' },
      { ...row, client_created_at: '2026-02-30T00:00:00Z' },
      { ...row, client_created_at: '2026-03-01T24:00:00Z' },
      { ...row, title: 'bad\ud800' },
      { ...row, metadata: 'not a task field' }
    ])
      await expect(open([row, invalid], 2)).rejects.toThrow(
        'Invalid Todo response'
      )
    await expect(open([row, row])).rejects.toThrow('Invalid Todo feed cursor')
    await expect(open([row])).resolves.toEqual({
      ...page,
      items: [row],
      cursor: 1
    })
  })

  it('keeps the operation until a valid receipt confirms the original creation time', async () => {
    const { row, state } = pending()
    const store = storeFor(state)
    const send = vi
      .fn(async () => reply(200, { ...page, items: [row], cursor: 1 }))
      .mockResolvedValueOnce(reply(200, { ...row, private: 'extra field' }))
      .mockResolvedValueOnce(
        reply(200, { ...row, client_created_at: row.server_created_at })
      )
      .mockResolvedValueOnce(reply(200, row))
    const worker = workspaceSync(
      store,
      scope,
      clientFor(send),
      Date.now() + 60000
    )
    await expect(worker.sync()).rejects.toThrow('Invalid Todo response')
    expect(await store.read()).toBe(state)
    await expect(worker.sync()).rejects.toThrow('receipt')
    expect(await store.read()).toBe(state)
    await expect(worker.sync()).resolves.toEqual({
      writes: 1,
      pages: 1,
      more: false
    })
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0])
    expect(send.mock.calls[2]).toEqual(send.mock.calls[0])
    expect(await store.read()).toMatchObject({
      cursor: 1,
      queue: [],
      rows: { [row.resource_id]: { row } }
    })
  })

  it('rejects a receipt at expiry and leaves the operation in its original queue', async () => {
    vi.useFakeTimers().setSystemTime(expires - 1)
    const { row, state } = pending()
    const store = storeFor(state)
    const worker = workspaceSync(
      store,
      scope,
      clientFor(async () => {
        vi.setSystemTime(expires)
        return reply(200, row)
      }),
      expires
    )
    await expect(worker.sync()).rejects.toMatchObject({ status: 401 })
    expect(await store.read()).toBe(state)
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
