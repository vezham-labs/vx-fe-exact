import { describe, expect, it } from 'vitest'

import {
  type TodoDraft,
  type TodoRow,
  type TodoService,
  type TodoSnapshot,
  applyChanges,
  discardRejected,
  discardReviewed,
  emptySnapshot,
  newDraft,
  openDraft,
  pendingWrites,
  readTodoSnapshot,
  referenceScope,
  referenceService,
  saveDraft,
  settleWrite,
  syncTodos,
  todoReviews,
  visibleTodos
} from '../src/connected'

const scope = { accountId: 'alice', workspaceId: 'work' }
const uuid = (n: number) =>
  '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const time = '2026-12-16T00:00:00Z'
const id = uuid(1)
const draft = { ...newDraft(scope, id, time), title: 'Milk' }
const row: TodoRow = {
  resource_id: id,
  version: 1,
  title: draft.title,
  client_created_at: time,
  server_created_at: time,
  done: false,
  deleted: false
}
const empty = emptySnapshot(scope)

const feed = (state: TodoSnapshot, ...items: TodoRow[]) =>
  applyChanges(state, scope, state.cursor, {
    items,
    cursor: state.cursor + items.length,
    more: false
  })
const queued = (state: TodoSnapshot, edit: TodoDraft, number = 10) => {
  const result = saveDraft(state, edit, uuid(number))
  if (result.status !== 'queued') throw Error(result.status)
  return result.state
}
const open = (state: TodoSnapshot) => {
  const edit = openDraft(state, scope, id)
  if (!edit) throw Error('Expected an editable task')
  return edit
}
const first = (state: TodoSnapshot) => pendingWrites(state, scope)[0]
const restart = (state: TodoSnapshot): TodoSnapshot => {
  const stored = JSON.stringify(state)
  const restored = readTodoSnapshot(JSON.parse(stored), state.scope)
  expect(restored.scope).toEqual(state.scope)
  expect(restored.cursor).toBe(state.cursor)
  return restored
}

describe('connected Todo drafts', () => {
  it('trims input and counts Unicode scalars, including emoji', () => {
    for (const title of ['   ', '🥛'.repeat(201), '\ud800']) {
      const invalid = { ...draft, title }
      expect(saveDraft(empty, invalid, uuid(10))).toEqual({
        status: 'invalid',
        draft: invalid
      })
    }
    const title = '🥛'.repeat(200)
    const state = queued(empty, { ...draft, title: ' ' + title + ' ' })
    expect(first(state).body.title).toBe(title)
    expect(empty.queue).toEqual([])
    expect(() => newDraft(scope, '1', time)).toThrow(/UUID/)
    expect(() => newDraft(scope, id, '2026-12-16')).toThrow(/creation time/)
  })
  it('keeps a stable ID and serializes dependent offline edits across a restart', () => {
    const created = queued(empty, draft)
    const done = queued(created, { ...open(created), done: true }, 11)
    const restored = restart(done)
    const reopened = queued(restored, { ...open(restored), done: false }, 12)
    const removed = queued(reopened, { ...open(reopened), deleted: true }, 13)
    expect(
      [created, done, reopened, removed].map(
        s => visibleTodos(s, scope).remaining
      )
    ).toEqual([1, 0, 1, 0])
    expect(visibleTodos(removed, scope).items).toEqual([])
    expect(removed.queue.map(op => op.base_version)).toEqual([0, 1, 2, 3])
    expect(removed.queue.every(op => op.resource_id === id)).toBe(true)
    expect(pendingWrites(removed, scope)).toEqual([first(created)])
    const saved = settleWrite(removed, first(created), { status: 200, row })
    expect(first(saved).body.operation_id).toBe(uuid(11))
    expect(settleWrite(saved, first(created), { status: 200, row })).toBe(saved)
    expect(() => saveDraft(created, open(created), uuid(10))).toThrow(
      /fresh operation ID/
    )
  })
  it.each([false, true])(
    'returns the open draft if a remote change arrived, deleted=%s',
    deleted => {
      const original = feed(empty, row)
      const edit = { ...open(original), title: 'Local edit' }
      const remote = { ...row, title: 'New on server', version: 2, deleted }
      const state = feed(original, remote)
      expect(saveDraft(state, edit, uuid(10))).toEqual({
        status: 'stale',
        draft: edit
      })
      expect(state.queue).toHaveLength(0)
      expect(state.rows[id]?.row).toEqual(remote)
      expect(original.rows[id]?.row).toEqual(row)
      expect(saveDraft(state, draft, uuid(11)).status).toBe('stale')
      if (deleted) expect(openDraft(state, scope, id)).toBeUndefined()
    }
  )
  it('detects another local tab editing the same task', () => {
    const original = feed(empty, row)
    const edit = open(original)
    const state = queued(original, { ...edit, title: 'From the other tab' })
    expect(saveDraft(state, edit, uuid(11)).status).toBe('stale')
  })
  it('allows a draft to survive acknowledgement of its own optimistic revision', () => {
    const local = queued(empty, draft)
    const edit = { ...open(local), title: 'Milk and bread' }
    const received = feed(local, row)
    expect(openDraft(received, scope, id)).toBeUndefined()
    const saved = settleWrite(restart(received), first(local), {
      status: 200,
      row
    })
    const state = queued(restart(saved), edit, 11)
    expect(first(state).body).toMatchObject({
      title: edit.title,
      base_version: 1
    })
  })
  it('distinguishes a remote revision with the same version from an acknowledgement', () => {
    const local = queued(empty, draft)
    const edit = open(local)
    const remote = { ...row, title: 'Different row' }
    const failed = settleWrite(local, first(local), {
      status: 409,
      current: remote
    })
    const reviewed = discardRejected(failed, first(local))
    expect(saveDraft(reviewed, edit, uuid(11)).status).toBe('stale')
    expect(open(reviewed).title).toBe(remote.title)
  })
})

describe('connected Todo sync', () => {
  it('retries identical data and retains newer server changes when a receipt arrives late', () => {
    const local = queued(empty, draft)
    const request = first(local)
    const newer = { ...row, version: 2, deleted: true }
    const state = feed(restart(local), row, newer)
    expect(JSON.stringify(first(state))).toBe(JSON.stringify(request))
    expect(visibleTodos(state, scope).items).toEqual([])
    expect(() =>
      settleWrite(state, request, { status: 200, row: newer })
    ).toThrow(/receipt/)
    const saved = settleWrite(state, request, { status: 200, row })
    expect(saved.rows[id]?.row).toEqual(newer)
    expect(saved.queue).toEqual([])
    expect(saveDraft(saved, draft, uuid(11)).status).toBe('stale')
  })
  it.each([400, 409, 422] as const)(
    'blocks the rejected task and its dependents on %i while other tasks continue',
    status => {
      const created = queued(empty, draft)
      const done = queued(created, { ...open(created), done: true }, 11)
      const state = queued(
        done,
        { ...newDraft(scope, uuid(2), time), title: 'Other' },
        12
      )
      const request = first(state)
      const blocked = restart(
        settleWrite(
          state,
          request,
          status === 409 ? { status, current: row } : { status }
        )
      )
      expect(blocked.blocked[id]).toBe(status)
      expect(openDraft(blocked, scope, id)).toBeUndefined()
      expect(blocked.queue).toEqual(state.queue)
      expect(
        pendingWrites(blocked, scope).map(op => op.body.resource_id)
      ).toEqual([uuid(2)])
      expect(discardRejected(blocked, first(blocked))).toBe(blocked)
      const reviewed = discardRejected(blocked, request)
      expect(reviewed.queue.map(op => op.resource_id)).toEqual([uuid(2)])
      expect(reviewed.blocked[id]).toBeUndefined()
    }
  )
  it.each([
    { ...scope, accountId: 'bob' },
    { ...scope, workspaceId: 'home' }
  ])('rejects work from a different scope %o', other => {
    const state = queued(empty, draft)
    const next = emptySnapshot(other)
    expect(() => visibleTodos(state, other)).toThrow(/mismatch/)
    expect(() => pendingWrites(state, other)).toThrow(/mismatch/)
    expect(() => saveDraft(next, draft, uuid(11))).toThrow(/mismatch/)
    expect(() => settleWrite(next, first(state), { status: 200, row })).toThrow(
      /mismatch/
    )
    expect(() =>
      applyChanges(next, scope, 0, { items: [row], cursor: 1, more: false })
    ).toThrow(/mismatch/)
  })
  it('keeps a rejected deletion reviewable after restart and refuses stale decisions', () => {
    const original = feed(empty, row)
    const changed = queued(original, {
      ...open(original),
      title: 'Edited offline'
    })
    const deleted = queued(changed, { ...open(changed), deleted: true }, 11)
    const remote = { ...row, version: 2, title: 'New shared title' }
    const pending = first(deleted)
    const blocked = restart(
      settleWrite(deleted, pending, { status: 409, current: remote })
    )
    expect(visibleTodos(blocked, scope).items).toEqual([])
    const [review] = todoReviews(blocked, scope)
    expect(review).toEqual({
      id,
      operation: uuid(10),
      version: 2,
      local: 'Delete Edited offline (active)',
      shared: 'New shared title (active)'
    })
    const foreign = { ...scope, accountId: 'someone-else' }
    expect(() => todoReviews(blocked, foreign)).toThrow(/mismatch/)
    expect(() =>
      discardReviewed(blocked, foreign, id, review.operation, 2)
    ).toThrow(/mismatch/)
    expect(discardReviewed(blocked, scope, id, uuid(11), 2)).toBe(blocked)
    const newer = feed(blocked, { ...remote, version: 3, deleted: true })
    expect(discardReviewed(newer, scope, id, review.operation, 2)).toBe(newer)
    expect(todoReviews(newer, scope)[0].shared).toBe('No current task')
    const kept = discardReviewed(blocked, scope, id, review.operation, 2)
    expect(visibleTodos(kept, scope).items).toEqual([remote])
    expect(kept.queue).toEqual([])
    expect(todoReviews(kept, scope)).toEqual([])
    expect(discardReviewed(kept, scope, id, review.operation, 2)).toBe(kept)
  })
  it('commits 100 + 1 changes in order and rejects invalid or stale pages without partial merges', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({
      ...row,
      resource_id: uuid(i + 1)
    }))
    const page = { items, cursor: 100, more: true }
    const firstPage = restart(applyChanges(empty, scope, 0, page))
    expect(firstPage.cursor).toBe(100)
    const state = feed(firstPage, { ...row, version: 2, deleted: true })
    expect(state.cursor).toBe(101)
    expect(visibleTodos(state, scope).remaining).toBe(99)
    expect(applyChanges(state, scope, 0, page)).toBe(state)
    expect(feed(state, row).rows[id]?.row.deleted).toBe(true)
    expect(() => applyChanges(empty, scope, 5, page)).toThrow(/cursor/)
    expect(() => applyChanges(empty, scope, 0, { ...page, cursor: 1 })).toThrow(
      /cursor/
    )
    expect(() =>
      applyChanges(state, scope, 101, { items: [], cursor: 101, more: true })
    ).toThrow(/cursor/)
    expect(() => feed(empty, row, { ...row, version: 0 })).toThrow(/version/)
    expect(empty.rows).toEqual({})
  })
})

describe('Todo sync across restarts', () => {
  const storage = (initial: TodoSnapshot) => {
    let saved = initial
    return {
      read: async () => saved,
      update: async (transform: (latest: TodoSnapshot) => TodoSnapshot) => {
        saved = restart(transform(saved))
      }
    }
  }
  const active = () => true
  const changes = async (_: typeof scope, after: number) => ({
    cursor: after,
    items: [],
    more: false
  })
  it('retains later local edits when the server acknowledges an in-flight creation', async () => {
    const store = storage(queued(empty, draft))
    const result = await syncTodos(
      store,
      {
        mutate: async request => {
          if (request.body.version === 1) {
            await store.update(latest =>
              queued(latest, { ...open(latest), done: true }, 11)
            )
          }
          return {
            status: 200,
            row: {
              ...row,
              version: request.body.version,
              done: request.body.done
            }
          }
        },
        changes
      },
      scope,
      active
    )
    expect(result).toEqual({ writes: 2, pages: 1, more: false })
    const state = await store.read()
    expect(state.queue).toHaveLength(0)
    expect(visibleTodos(state, scope).remaining).toBe(0)
  })

  it('rejects a late receipt after sign-out and retries the identical operation on restart', async () => {
    const initial = queued(empty, draft)
    const store = storage(initial)
    let valid = true
    await expect(
      syncTodos(
        store,
        {
          mutate: async () => {
            valid = false
            return { status: 200, row }
          },
          changes
        },
        scope,
        () => valid
      )
    ).rejects.toThrow('session')
    expect(await store.read()).toEqual(initial)
    const resumed = storage(restart(await store.read()))
    await syncTodos(
      resumed,
      {
        mutate: async request => {
          expect(request).toEqual(first(initial))
          return { status: 200, row }
        },
        changes
      },
      scope,
      active
    )
    expect((await resumed.read()).queue).toHaveLength(0)
  })

  it('does not advance the cursor when a page transaction fails', async () => {
    const store = storage(empty)
    const service: TodoService = {
      mutate: async () => {
        throw Error('unexpected write')
      },
      changes: async () => ({ cursor: 1, items: [row], more: true })
    }
    await expect(
      syncTodos(
        {
          read: store.read,
          update: async transform => {
            transform(await store.read())
            throw Error('out of space')
          }
        },
        service,
        scope,
        active
      )
    ).rejects.toThrow('out of space')
    expect(await store.read()).toEqual(empty)
    await expect(syncTodos(store, service, scope, active, 1)).resolves.toEqual({
      writes: 0,
      pages: 1,
      more: true
    })
    expect((await store.read()).cursor).toEqual(1)
  })

  it('allows other tasks to sync after a permanent validation failure', async () => {
    const other = { ...draft, resourceId: uuid(2) }
    const store = storage(queued(queued(empty, draft), other, 11))
    const result = await syncTodos(
      store,
      {
        mutate: async request =>
          request.body.resource_id === id
            ? { status: 422 }
            : { status: 200, row: { ...row, resource_id: other.resourceId } },
        changes
      },
      scope,
      active
    )
    expect(result.writes).toBe(2)
    const state = await store.read()
    expect(state.blocked[id]).toBe(422)
    expect(state.queue.map(op => op.resource_id)).toEqual([id])
    expect(pendingWrites(state, scope)).toEqual([])
  })
})

describe('Loopback transport', () => {
  it('never dispatches outside the synthetic workspace', async () => {
    let calls = 0
    const service = referenceService(async () => {
      calls++
      throw Error('unexpected dispatch')
    })
    await expect(service.changes(scope, 0)).rejects.toThrow('disposable')
    await expect(service.mutate(first(queued(empty, draft)))).rejects.toThrow(
      'disposable'
    )
    expect(calls).toBe(0)
  })
  it('refuses malformed rows, unbounded pages and incomplete conflicts', async () => {
    const transport = (status: number, data: unknown) =>
      referenceService(async () => ({ status, json: async () => data }))
    for (const items of [
      [{ ...row, done: 'yes' }],
      [{ ...row, resource_id: 'invalid' }],
      Array(101).fill(row)
    ]) {
      await expect(
        transport(200, { cursor: items.length, more: false, items }).changes(
          referenceScope,
          0
        )
      ).rejects.toThrow()
    }
    const write = { ...first(queued(empty, draft)), scope: referenceScope }
    await expect(transport(409, {}).mutate(write)).rejects.toThrow('conflict')
    await expect(
      transport(409, { current: row, unexpected: true }).mutate(write)
    ).rejects.toThrow('conflict')
    await expect(
      transport(409, { current: row }).mutate(write)
    ).resolves.toEqual({ status: 409, current: row })
    await expect(transport(503, {}).mutate(write)).rejects.toThrow(
      'unavailable'
    )
    await expect(transport(422, {}).mutate(write)).resolves.toEqual({
      status: 422
    })
  })
})

describe('stored Todo snapshots', () => {
  it('rejects repeated IDs even across different tasks and confirmed receipts', () => {
    const state = queued(empty, draft)
    const body = first(state).body
    const other = { ...body, resource_id: uuid(2) }
    const saved = settleWrite(state, first(state), { status: 200, row })
    for (const damaged of [
      { ...state, queue: [body, other] },
      { ...saved, queue: [other] }
    ]) {
      expect(() => readTodoSnapshot(damaged, scope)).toThrow(
        'Repeated operation'
      )
    }
    expect(readTodoSnapshot(state, scope)).toBe(state)
    expect(readTodoSnapshot(saved, scope)).toBe(saved)
  })

  it('validates the entire pending chain before returning earlier valid edits', () => {
    const created = queued(empty, draft)
    const state = queued(created, { ...open(created), done: true }, 11)
    const initial = first(state).body
    const update = state.queue[1]
    if (!update) throw new Error('Missing second edit')
    for (const damaged of [
      { ...update, version: 4, base_version: 3 },
      { ...update, client_created_at: '2026-02-30T00:00:00Z' },
      { ...update, client_created_at: '2026-01-01T00:00:00Z' },
      { ...update, title: ' ' },
      { ...update, extra: 'not part of the mutation' },
      { ...update, done: 1 }
    ])
      expect(() =>
        readTodoSnapshot({ ...state, queue: [initial, damaged] }, scope)
      ).toThrow()
    expect(() =>
      readTodoSnapshot(
        { ...state, queue: [{ ...initial, deleted: true }, update] },
        scope
      )
    ).toThrow()
    expect(() =>
      readTodoSnapshot({ ...state, queue: [update] }, scope)
    ).toThrow()
    expect(readTodoSnapshot(state, scope)).toBe(state)
  })

  it('preserves a local conflict while rejecting wrong owners, orphaned rejections and invalid rows', () => {
    const state = queued(empty, draft)
    const remote = { ...row, version: 2, title: 'Remote' }
    const conflict = settleWrite(state, first(state), {
      status: 409,
      current: remote
    })
    expect(readTodoSnapshot(conflict, scope)).toBe(conflict)
    expect(() =>
      readTodoSnapshot(conflict, { ...scope, accountId: 'bob' })
    ).toThrow()
    expect(() =>
      readTodoSnapshot(conflict, { ...scope, workspaceId: 'other' })
    ).toThrow()
    for (const bad of [
      null,
      undefined,
      { ...empty, cursor: -1 },
      { ...empty, blocked: { [id]: 409 } },
      { ...state, blocked: { [id]: 404 } },
      { ...state, rows: { [uuid(2)]: { row } } },
      {
        ...state,
        rows: { [id]: { row: { ...row, server_created_at: 'invalid' } } }
      }
    ])
      expect(() => readTodoSnapshot(bad, scope)).toThrow()
  })
})
