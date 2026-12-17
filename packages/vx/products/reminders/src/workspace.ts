import {
  type Change,
  type List,
  type Role,
  changeList,
  summarize
} from './index'

export type ReminderScope = { account: string; workspace: string; list: string }
export type WorkspaceBoard = List & {
  role: Role
  revision: number
  members?: Record<string, 'viewer' | 'editor'>
}
type Action =
  | Change
  | { type: 'share'; member: string; role: 'viewer' | 'editor' | 'removed' }
export type Request = Action & { operation: string; base: number }
export type Snapshot = {
  scope: ReminderScope
  board: WorkspaceBoard
  pending?: Request
  conflict?: boolean
  message: string
}
export type Transport = (
  path: string,
  request?: Request
) => Promise<{ status: number; json: () => Promise<unknown> }>
export const snapshotKey = (scope: ReminderScope) => {
  const parts = [scope.account, scope.workspace, scope.list]
  if (!parts.every(value => /^[a-z][a-z0-9-]{0,62}$/.test(value)))
    throw Error('Invalid reminder scope')
  return JSON.stringify(parts)
}
export const localList = (
  scope: ReminderScope,
  message = 'Sync to open this list.'
): Snapshot => ({
  scope,
  board: { revision: 0, role: 'removed', items: [], nextId: 1 },
  message
})
export const checkScope = (scope: ReminderScope, s: Snapshot) => {
  if (snapshotKey(scope) !== snapshotKey(s.scope))
    throw Error('Wrong reminder session')
  return s
}
export const queueChange = (
  s: Snapshot,
  action: Action,
  operation: string
): Snapshot => {
  if (s.pending) return { ...s, message: 'Review the pending change first.' }
  if (action.type === 'share') {
    if (s.board.role !== 'owner' || action.member === s.scope.account)
      return { ...s, message: 'Only the owner can manage sharing.' }
  } else {
    const result = changeList(s.board, s.board.role, action)
    if (!result.ok) return { ...s, message: result.message }
  }
  return {
    ...s,
    pending: { ...action, base: s.board.revision, operation },
    message: 'Saved on this device. Sync to share.'
  }
}
export const displayList = (s: Snapshot) => {
  const { pending, board } = s
  const preview =
    pending && pending.type !== 'share' && !s.conflict
      ? changeList(board, board.role, pending).list
      : board
  const data = summarize(preview, board.role)
  return {
    items: data.items,
    remaining: data.remaining,
    editable: data.editable && !pending,
    role: board.role,
    revision: board.revision,
    pending: !!pending,
    conflict: !!s.conflict,
    message: s.message,
    draft:
      pending?.type === 'edit'
        ? pending.edit.note
        : pending?.type === 'add'
          ? pending.title
          : (pending?.type ?? '')
  }
}
export const discardConflict = (s: Snapshot): Snapshot =>
  s.conflict
    ? { scope: s.scope, board: s.board, message: 'Kept the current list.' }
    : s

const validBoard = (data: unknown): data is WorkspaceBoard => {
  if (!data || typeof data !== 'object') return false
  const b = data as WorkspaceBoard
  return (
    Number.isSafeInteger(b.revision) &&
    b.revision > 0 &&
    ['owner', 'editor', 'viewer'].includes(b.role) &&
    Number.isSafeInteger(b.nextId) &&
    b.nextId > 0 &&
    Array.isArray(b.items) &&
    b.items.length <= 500 &&
    b.items.every(
      x =>
        x &&
        typeof x.id === 'string' &&
        typeof x.title === 'string' &&
        typeof x.note === 'string' &&
        typeof x.day === 'string' &&
        typeof x.time === 'string' &&
        typeof x.done === 'boolean' &&
        typeof x.daily === 'boolean' &&
        typeof x.next === 'string' &&
        Number.isSafeInteger(x.version) &&
        x.version > 0
    )
  )
}

// vx-bot/NOTE: The caller serializes SQLite changes. Failed requests leave the original operation available after a restart.
export const syncList = async (
  scope: ReminderScope,
  s: Snapshot,
  send: Transport
): Promise<Snapshot> => {
  checkScope(scope, s)
  const path =
    '/api/v1/workspaces/' + scope.workspace + '/reminders/' + scope.list
  const response = await send(path, s.conflict ? undefined : s.pending)
  if (response.status === 401 || response.status === 403)
    return localList(scope, 'List access unavailable. Local data cleared.')
  if ([400, 422].includes(response.status) && s.pending)
    return {
      ...s,
      conflict: true,
      message: 'Change rejected. Review before discarding.'
    }
  if (response.status !== 200 && response.status !== 409)
    throw Error('Sync unavailable')
  const board = await response.json()
  if (!validBoard(board) || board.revision < s.board.revision)
    throw Error('Invalid reminder list')
  if (response.status === 409 || s.conflict) {
    if (!s.pending) throw Error('Unexpected conflict')
    return {
      ...s,
      board,
      conflict: true,
      message: 'The list changed. Compare your draft before discarding.'
    }
  }
  return { scope, board, message: 'Up to date' }
}
