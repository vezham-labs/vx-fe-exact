import { commit, exchange, lookup, stamp } from 'local/todo-store'

import {
  type TodoDraft,
  type TodoSnapshot,
  type TodoStore,
  discardReviewed,
  draftReader,
  emptySnapshot,
  newDraft,
  openDraft,
  referenceScope,
  referenceService,
  saveDraft,
  syncTodos,
  todoReviews,
  visibleTodos
} from '@vx/todos/connected'

const scopeKey = () =>
  JSON.stringify([referenceScope.accountId, referenceScope.workspaceId])
const decode = (body: string): TodoSnapshot =>
  body ? JSON.parse(body) : emptySnapshot(referenceScope)
const openStore = (): TodoStore => ({
  read: async () => decode(await lookup({ key: scopeKey() })),
  update: async transform => {
    const previous = await lookup({ key: scopeKey() })
    const before = decode(previous)
    const after = transform(before)
    if (
      before !== after &&
      !(await commit({
        key: scopeKey(),
        previous,
        next: JSON.stringify(after)
      }))
    )
      throw new Error('Local list changed')
  }
})
const service = () =>
  referenceService(async (path, mutation) => {
    const result = JSON.parse(
      await exchange({ path, body: mutation ? JSON.stringify(mutation) : '' })
    )
    return { status: result.status, json: async () => JSON.parse(result.text) }
  })
export const localTasks = async () => {
  const state = await openStore().read()
  const { items, remaining } = visibleTodos(state, referenceScope)
  const reviews = todoReviews(state, referenceScope)
  const draftFor = draftReader(state, referenceScope)
  return {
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
const nextStamp = async () => {
  const raw = await stamp()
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
const save = async (edit: (state: TodoSnapshot) => TodoDraft | undefined) => {
  const { id: operation } = await nextStamp()
  let saved = false
  await openStore().update(state => {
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
export const addTask = async (title: string) => {
  const value = await nextStamp()
  return await save(() => ({
    ...newDraft(referenceScope, value.id, value.date),
    title
  }))
}
export const changeTask = async (
  id: string,
  version: number,
  operation: string,
  done: boolean,
  deleted: boolean
) => {
  return await save(state => {
    const draft = openDraft(state, referenceScope, id)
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
  id: string,
  operation: string,
  version: number
) => {
  let discarded = false
  await openStore().update(state => {
    const next = discardReviewed(state, referenceScope, id, operation, version)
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
export const syncTasks = async () => {
  try {
    const result = await syncTodos(
      openStore(),
      service(),
      referenceScope,
      () => true
    )
    return {
      saved: true,
      message: result.more
        ? 'More changes available. Sync again.'
        : 'Sync finished.'
    }
  } catch {
    return {
      saved: false,
      message: 'Sync unavailable. Changes remain on this device.'
    }
  }
}

export const grants = 'clock'
