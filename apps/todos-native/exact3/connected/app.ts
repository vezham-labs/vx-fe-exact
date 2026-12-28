import {
  commit,
  enter,
  exchange,
  leave,
  lookup,
  profile,
  stamp
} from 'local/todo-store'

import {
  type TodoDraft,
  type TodoSnapshot,
  type TodoStore,
  discardReviewed,
  draftReader,
  emptySnapshot,
  newDraft,
  openDraft,
  readTodoSnapshot,
  referenceService,
  saveDraft,
  syncTodos,
  todoReviews,
  visibleTodos,
  workspaceService
} from '@vx/todos/connected'
import { todoWorkspaceClient } from '@vx/todos/workspace'

type Profile = {
  accountId: string
  workspaceId: string
  epoch: string
  lifetime: number
}
const identity = async (): Promise<Profile | null> =>
  JSON.parse(await profile())
const scopeOf = (user: Profile) => ({
  accountId: user.accountId,
  workspaceId: user.workspaceId
})
const active = async (epoch: string) => {
  const user = await identity()
  if (!user || user.epoch !== epoch) throw new Error('Session ended')
  return user
}
const openStore = (user: Profile): TodoStore => {
  const scope = scopeOf(user)
  const epoch = user.epoch
  const key = JSON.stringify([scope.accountId, scope.workspaceId])
  const decode = (body: string): TodoSnapshot =>
    body ? readTodoSnapshot(JSON.parse(body), scope) : emptySnapshot(scope)
  return {
    read: async () => decode(await lookup({ key, epoch })),
    update: async transform => {
      const previous = await lookup({ key, epoch })
      const before = decode(previous)
      const after = transform(before)
      if (
        before !== after &&
        !(await commit({
          key,
          epoch,
          previous,
          next: JSON.stringify(readTodoSnapshot(after, scope))
        }))
      )
        throw new Error('Local list changed')
    }
  }
}
const service = (user: Profile) => {
  const request = async (path: string, mutation?: unknown) => {
    const result = JSON.parse(
      await exchange({
        epoch: user.epoch,
        path,
        body: mutation ? JSON.stringify(mutation) : ''
      })
    )
    return { status: result.status, json: async () => JSON.parse(result.text) }
  }
  if (user.epoch === 'demo') return referenceService(request)
  const scope = scopeOf(user)
  return workspaceService(
    scope,
    todoWorkspaceClient(scope.workspaceId, {
      accountId: scope.accountId,
      send: request
    })
  )
}
export const chooseProfile = async (account: string, workspace: string) => {
  let epoch = ''
  try {
    epoch = await enter({ account, workspace })
    const user = await active(epoch)
    if (user.accountId !== account || user.workspaceId !== workspace)
      throw new Error('Profile mismatch')
    await service(user).changes(scopeOf(user), 0)
    await active(epoch)
    return { saved: true, message: 'Sync to get shared tasks.' }
  } catch {
    if (epoch) await leave({ epoch })
    return { saved: false, message: 'Unable to open this workspace.' }
  }
}
export const leaveProfile = async (epoch: string, expired: boolean) => {
  await leave({ epoch })
  return {
    saved: true,
    message: expired
      ? 'Session expired. Sign in again.'
      : 'Choose a local test account.'
  }
}
export const localTasks = async () => {
  const user = await identity()
  if (!user)
    return {
      choose: true,
      epoch: '',
      account: '',
      lifetime: 0,
      items: [],
      remaining: 0,
      queued: 0,
      cursor: 0,
      reviews: []
    }
  const scope = scopeOf(user)
  const state = await openStore(user).read()
  const { items, remaining } = visibleTodos(state, scope)
  const reviews = todoReviews(state, scope)
  const draftFor = draftReader(state, scope)
  const label =
    user.accountId === 'bob'
      ? 'Bob · North'
      : user.workspaceId === 'south'
        ? 'Alice · South'
        : 'Alice · North'
  return {
    choose: false,
    epoch: user.epoch,
    account: user.epoch === 'demo' ? '' : label,
    lifetime: user.lifetime,
    remaining,
    queued: state.queue.length,
    cursor: state.cursor,
    reviews,
    items: items.map(row => {
      const draft = draftFor(row.resource_id)
      return {
        id: row.resource_id,
        title: row.title,
        done: row.done,
        version: row.version,
        operation: draft?.operationId ?? '',
        locked: !draft
      }
    })
  }
}
const nextStamp = async (user: Profile) => {
  const raw = await stamp({ epoch: user.epoch })
  try {
    const value = JSON.parse(raw)
    if (
      value &&
      typeof value.id === 'string' &&
      value.id.length === 36 &&
      typeof value.date === 'string' &&
      value.date.length > 0
    )
      return { id: value.id, date: value.date }
  } catch {
    throw new Error('Invalid device stamp')
  }
  throw new Error('Invalid device stamp')
}
const save = async (
  user: Profile,
  edit: (state: TodoSnapshot) => TodoDraft | undefined
) => {
  const { id: operation } = await nextStamp(user)
  let saved = false
  await openStore(user).update(state => {
    const draft = edit(state)
    if (!draft) return state
    const result = saveDraft(state, draft, operation)
    if (result.status !== 'queued') return state
    saved = true
    return result.state
  })
  return {
    saved,
    message: saved
      ? 'Saved on this device.'
      : 'The task changed or the title is invalid.'
  }
}
export const addTask = async (epoch: string, title: string) => {
  const user = await active(epoch)
  const value = await nextStamp(user)
  return await save(user, () => ({
    ...newDraft(scopeOf(user), value.id, value.date),
    title
  }))
}
export const changeTask = async (
  epoch: string,
  id: string,
  version: number,
  operation: string,
  done: boolean,
  deleted: boolean
) => {
  const user = await active(epoch)
  return await save(user, state => {
    const draft = openDraft(state, scopeOf(user), id)
    if (
      !draft ||
      draft.version !== version ||
      (draft.operationId ?? '') !== operation
    )
      return
    return { ...draft, done, deleted }
  })
}
export const discardTask = async (
  epoch: string,
  id: string,
  operation: string,
  version: number
) => {
  const user = await active(epoch)
  let discarded = false
  await openStore(user).update(state => {
    const next = discardReviewed(state, scopeOf(user), id, operation, version)
    discarded = next !== state
    return next
  })
  return {
    saved: discarded,
    message: discarded
      ? 'Kept the shared version.'
      : 'Review the latest shared version.'
  }
}
export const syncTasks = async (epoch: string) => {
  try {
    const user = await active(epoch)
    const result = await syncTodos(
      openStore(user),
      service(user),
      scopeOf(user),
      () => true
    )
    await active(epoch)
    return {
      saved: true,
      message: result.more
        ? 'More changes available. Sync again.'
        : 'Sync finished.'
    }
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'status' in error &&
      (error.status === 401 || error.status === 403)
    ) {
      await leave({ epoch })
      return {
        saved: false,
        message:
          error.status === 403
            ? 'Workspace access removed.'
            : 'Session ended. Sign in again.'
      }
    }
    return {
      saved: false,
      message: 'Sync unavailable. Changes remain on this device.'
    }
  }
}

export const grants = 'clock'
