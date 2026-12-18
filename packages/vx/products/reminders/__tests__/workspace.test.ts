import { describe, expect, it } from 'vitest'

import {
  type Snapshot,
  discardConflict,
  displayList,
  localList,
  queueChange,
  snapshotKey,
  syncList
} from '../src/workspace'

const scope = { account: 'alice', workspace: 'north', list: 'team' }
const initial = (): Snapshot => ({
  ...localList(scope),
  board: { role: 'editor', revision: 1, nextId: 1, items: [] }
})
const queue = () =>
  queueChange(initial(), { type: 'add', title: 'Offline' }, 'test-id')
const response = (status: number, data?: unknown) => async () => ({
  status,
  json: async () => data
})
describe('private list synchronization', () => {
  it('refuses a queued operation under a different account, workspace or list', async () => {
    for (const change of [
      { account: 'bob' },
      { workspace: 'south' },
      { list: 'other' }
    ]) {
      await expect(
        syncList({ ...scope, ...change }, queue(), async () => {
          throw Error('unexpected call')
        })
      ).rejects.toThrow('Wrong reminder session')
    }
    expect(() => snapshotKey({ ...scope, list: '../team' })).toThrow()
  })
  it('retains the same operation after a failed transport and a cold restart', async () => {
    const before = queue()
    const pending = before.pending
    expect(displayList(before).items[0].title).toBe('Offline')
    expect(displayList(before).editable).toBe(false)
    expect(
      queueChange(before, { type: 'add', title: 'Second' }, 'second').pending
    ).toEqual(pending)
    await expect(syncList(scope, before, response(503))).rejects.toThrow()
    const stored = JSON.stringify(before)
    const durable: typeof before = JSON.parse(stored)
    expect(durable.pending).toEqual(pending)
    const result = await syncList(scope, durable, async (path, request) => {
      expect(path).toBe('/api/v1/workspaces/north/reminders/team')
      expect(request).toEqual(pending)
      return response(200, {
        ...before.board,
        revision: 2,
        nextId: 2,
        items: displayList(before).items
      })()
    })
    expect(result.pending).toBeUndefined()
    expect(displayList(result).items[0].title).toBe('Offline')
  })
  it('preserves the draft across an explicit refresh and never replays a stale write', async () => {
    const latest = { ...initial().board, revision: 3 }
    const conflict = await syncList(scope, queue(), response(409, latest))
    const refreshed = await syncList(scope, conflict, async (_, request) => {
      expect(request).toBeUndefined()
      return response(200, latest)()
    })
    expect(displayList(refreshed)).toMatchObject({
      draft: 'Offline',
      items: [],
      conflict: true
    })
    expect(discardConflict(refreshed).pending).toBeUndefined()
    expect(discardConflict(queue()).pending).toBeDefined()
  })
  it('removes scoped contents after access is denied and blocks unauthorized sharing', async () => {
    for (const status of [401, 403]) {
      const cleared = await syncList(scope, queue(), response(status))
      expect(cleared.pending).toBeUndefined()
      expect(displayList(cleared)).toMatchObject({
        draft: '',
        role: 'removed',
        editable: false,
        items: []
      })
    }
    const share = { type: 'share', member: 'bob', role: 'editor' } as const
    expect(queueChange(initial(), share, 'op').pending).toBeUndefined()
    const owner = initial()
    owner.board.role = 'owner'
    expect(queueChange(owner, share, 'op').pending).toMatchObject(share)
  })
  it('rejects malformed snapshots, unrecognized roles and regressing revisions', async () => {
    const earlier = queue()
    earlier.board.revision = 4
    for (const board of [
      null,
      {},
      initial().board,
      { ...earlier.board, role: 'other' },
      { ...earlier.board, items: [{}] }
    ]) {
      await expect(
        syncList(scope, earlier, response(200, board))
      ).rejects.toThrow('Invalid reminder list')
    }
  })
})
