export type TodoScope = Readonly<{ accountId: string; workspaceId: string }>

export type TodoRow = Readonly<{
  resource_id: string
  title: string
  done: boolean
  deleted: boolean
  client_created_at: string
  server_created_at?: string
  version: number
}>

export type TodoMutation = TodoRow &
  Readonly<{
    operation_id: string
    base_version: number
  }>

type Confirmed = Readonly<{ row: TodoRow; operationId?: string }>
type Rejection = 400 | 409 | 422
type ById<T> = Readonly<Record<string, T | undefined>>

// vx-bot/NOTE: Commit the entire snapshot in one transaction so no cursor outlives its rows.
export type TodoSnapshot = Readonly<{
  scope: TodoScope
  rows: ById<Confirmed>
  queue: readonly TodoMutation[]
  blocked: ById<Rejection>
  cursor: number
}>

export type TodoDraft = Readonly<{
  scope: TodoScope
  resourceId: string
  createdAt: string
  version: number
  operationId?: string
  title: string
  done: boolean
  deleted: boolean
}>

export type TodoWrite = Readonly<{ scope: TodoScope; body: TodoMutation }>
export type TodoReply =
  | { status: 200; row: TodoRow }
  | { status: 409; current: TodoRow }
  | { status: 400 | 422 }

export type ChangePage = {
  cursor: number
  items: readonly TodoRow[]
  more: boolean
}

// vx-bot/NOTE: The wire format uses UUID-keyed records. Native Exact 3 requires Map for variable keys.
const indexById = <T>(entries: ById<T>) => new Map(Object.entries(entries))

const checkId = (id: string) => {
  if (
    typeof id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)
  )
    throw new Error('Expected a lowercase UUID')
}

const checkScope = ({ scope }: TodoSnapshot, active: TodoScope) => {
  if (
    scope.accountId !== active.accountId ||
    scope.workspaceId !== active.workspaceId
  )
    throw new Error('Todo account or workspace mismatch')
}

export const emptySnapshot = (scope: TodoScope): TodoSnapshot => {
  if (!scope.accountId.trim() || !scope.workspaceId.trim())
    throw new Error('Missing Todo scope')
  return { scope: { ...scope }, rows: {}, queue: [], blocked: {}, cursor: 0 }
}

export const visibleTodos = (state: TodoSnapshot, scope: TodoScope) => {
  checkScope(state, scope)
  const latest = new Map<string, TodoRow>()
  for (const entry of Object.values(state.rows)) {
    if (entry) latest.set(entry.row.resource_id, entry.row)
  }
  for (const op of state.queue) {
    if (!latest.get(op.resource_id)?.deleted) latest.set(op.resource_id, op)
  }
  const items = [...latest.values()].filter(row => !row.deleted)
  return { items, remaining: items.filter(row => !row.done).length }
}

// vx-bot/NOTE: Go emits RFC3339Nano. Reject impossible dates before a host can normalize them.
const validTime = (value: unknown) => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(
      value
    )
  )
    return false
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  if (month !== 2) return day < 31 || ![4, 6, 9, 11].includes(month)
  const year = Number(value.slice(0, 4))
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return day <= (leap ? 29 : 28)
}

export const newDraft = (
  scope: TodoScope,
  resourceId: string,
  createdAt: string
): TodoDraft => {
  checkId(resourceId)
  if (!validTime(createdAt)) throw new Error('Invalid Todo creation time')
  return {
    scope: { ...scope },
    resourceId,
    createdAt,
    version: 0,
    title: '',
    done: false,
    deleted: false
  }
}

export const draftReader = (state: TodoSnapshot, scope: TodoScope) => {
  checkScope(state, scope)
  const rows = indexById(state.rows)
  const blocked = indexById(state.blocked)
  const chains = new Map<string, { base: number; last: TodoMutation }>()
  for (const op of state.queue) {
    const prior = chains.get(op.resource_id)
    chains.set(op.resource_id, {
      base: prior?.base ?? op.base_version,
      last: op
    })
  }
  return (resourceId: string): TodoDraft | undefined => {
    checkId(resourceId)
    const saved = rows.get(resourceId)
    const local = chains.get(resourceId)
    // vx-bot/NOTE: If the feed arrives first, wait for the receipt before allowing another edit.
    if (
      blocked.has(resourceId) ||
      (local && local.base !== (saved?.row.version ?? 0))
    )
      return
    const pending = local?.last
    const row = pending ?? saved?.row
    if (!row || row.deleted) return
    return {
      scope: state.scope,
      resourceId,
      createdAt: row.client_created_at,
      operationId: pending?.operation_id ?? saved?.operationId,
      version: row.version,
      title: row.title,
      done: row.done,
      deleted: false
    }
  }
}
export const openDraft = (
  state: TodoSnapshot,
  scope: TodoScope,
  resourceId: string
) => draftReader(state, scope)(resourceId)

type SaveResult =
  | { status: 'queued'; state: TodoSnapshot }
  | { status: 'stale' | 'invalid'; draft: TodoDraft }

export const saveDraft = (
  state: TodoSnapshot,
  draft: TodoDraft,
  operationId: string
): SaveResult => {
  checkScope(state, draft.scope)
  const { resourceId, version, createdAt } = draft
  checkId(resourceId)
  checkId(operationId)
  if (
    state.queue.some(op => op.operation_id === operationId) ||
    Object.values(state.rows).some(entry => entry?.operationId === operationId)
  )
    throw new Error('Use a fresh operation ID for each edit')

  const title = draft.title.trim()
  if (!title || [...title].length > 200 || /[\ud800-\udfff]/u.test(title))
    return { status: 'invalid', draft }

  if (version === 0) {
    if (
      Object.hasOwn(state.rows, resourceId) ||
      state.queue.some(op => op.resource_id === resourceId)
    )
      return { status: 'stale', draft }
  } else {
    const current = openDraft(state, draft.scope, resourceId)
    if (
      !current ||
      current.version !== version ||
      current.operationId !== draft.operationId ||
      current.createdAt !== createdAt
    )
      return { status: 'stale', draft }
  }

  const mutation: TodoMutation = {
    resource_id: resourceId,
    operation_id: operationId,
    base_version: version,
    version: version + 1,
    client_created_at: createdAt,
    title,
    done: draft.done,
    deleted: draft.deleted
  }
  return {
    status: 'queued',
    state: { ...state, queue: [...state.queue, mutation] }
  }
}

// vx-bot/NOTE: Retry the same payload after a timeout. Serialize writes per task.
export const pendingWrites = (
  state: TodoSnapshot,
  scope: TodoScope
): TodoWrite[] => {
  checkScope(state, scope)
  const seen = new Set<string>()
  const writes: TodoWrite[] = []
  for (const body of state.queue) {
    const id = body.resource_id
    if (seen.has(id) || Object.hasOwn(state.blocked, id)) continue
    seen.add(id)
    writes.push({ scope: state.scope, body })
  }
  return writes
}

const merge = (
  rows: Map<string, Confirmed | undefined>,
  row: TodoRow,
  operationId?: string
) => {
  checkId(row.resource_id)
  if (!Number.isSafeInteger(row.version) || row.version < 1)
    throw new Error('Invalid Todo version')
  const saved = rows.get(row.resource_id)
  if (
    saved &&
    (row.version < saved.row.version ||
      (row.version === saved.row.version && !operationId))
  )
    return
  rows.set(row.resource_id, { row: { ...row }, operationId })
}

export const settleWrite = (
  state: TodoSnapshot,
  request: TodoWrite,
  reply: TodoReply
): TodoSnapshot => {
  checkScope(state, request.scope)
  const id = request.body.resource_id
  const head = state.queue.find(op => op.resource_id === id)
  if (
    !head ||
    head.operation_id !== request.body.operation_id ||
    Object.hasOwn(state.blocked, id)
  )
    return state
  if (reply.status === 200) {
    const { row } = reply
    if (
      row.resource_id !== id ||
      row.version !== head.version ||
      row.client_created_at !== head.client_created_at ||
      row.title !== head.title ||
      row.done !== head.done ||
      row.deleted !== head.deleted
    )
      throw new Error('Todo receipt does not match the queued operation')
    const rows = indexById(state.rows)
    merge(rows, row, head.operation_id)
    return {
      ...state,
      rows: Object.fromEntries(rows),
      queue: state.queue.filter(op => op !== head)
    }
  }

  const rows = indexById(state.rows)
  if (reply.status === 409) {
    if (reply.current.resource_id !== id)
      throw new Error('Todo conflict mismatch')
    merge(rows, reply.current)
  }
  return {
    ...state,
    rows: Object.fromEntries(rows),
    blocked: Object.fromEntries(indexById(state.blocked).set(id, reply.status))
  }
}

// vx-bot/NOTE: After review, discard the failed chain and open a fresh draft for any replacement edit.
export const discardRejected = (
  state: TodoSnapshot,
  request: TodoWrite
): TodoSnapshot => {
  checkScope(state, request.scope)
  const id = request.body.resource_id
  const head = state.queue.find(op => op.resource_id === id)
  if (
    !Object.hasOwn(state.blocked, id) ||
    head?.operation_id !== request.body.operation_id
  )
    return state
  const blocked = indexById(state.blocked)
  blocked.delete(id)
  return {
    ...state,
    blocked: Object.fromEntries(blocked),
    queue: state.queue.filter(op => op.resource_id !== id)
  }
}

// vx-bot/NOTE: A pending deletion is hidden from the normal list. Keep its entire rejected chain reviewable.
export const todoReviews = (state: TodoSnapshot, scope: TodoScope) => {
  checkScope(state, scope)
  const chains = new Map<string, { operation: string; last: TodoMutation }>()
  for (const op of state.queue) {
    const id = op.resource_id
    if (!Object.hasOwn(state.blocked, id)) continue
    const chain = chains.get(id)
    if (chain) chain.last = op
    else chains.set(id, { operation: op.operation_id, last: op })
  }
  const label = (row: TodoRow) =>
    row.title + (row.done ? ' (completed)' : ' (active)')
  if (!chains.size) return []
  const rows = indexById(state.rows)
  return Array.from(chains, ([id, { operation, last }]) => {
    const remote = rows.get(id)?.row
    return {
      id,
      operation,
      version: remote?.version ?? 0,
      local: (last.deleted ? 'Delete ' : '') + label(last),
      shared: remote && !remote.deleted ? label(remote) : 'No current task'
    }
  })
}

export const discardReviewed = (
  state: TodoSnapshot,
  scope: TodoScope,
  id: string,
  operation: string,
  version: number
) => {
  checkScope(state, scope)
  const body = state.queue.find(op => op.resource_id === id)
  if (
    !body ||
    body.operation_id !== operation ||
    (indexById(state.rows).get(id)?.row.version ?? 0) !== version
  )
    return state
  return discardRejected(state, { scope, body })
}

// vx-bot/NOTE: A sign-in checks the first page without applying it to a local store.
const checkPageCursor = (after: number, page: ChangePage) => {
  if (
    !Number.isSafeInteger(page.cursor) ||
    (page.items.length
      ? page.cursor - after < page.items.length
      : page.more || page.cursor !== after)
  )
    throw new Error('Invalid Todo feed cursor')
}

export const applyChanges = (
  state: TodoSnapshot,
  scope: TodoScope,
  after: number,
  page: ChangePage
): TodoSnapshot => {
  checkScope(state, scope)
  if (after < state.cursor) return state
  if (after !== state.cursor) throw new Error('Invalid Todo feed cursor')
  checkPageCursor(after, page)
  if (!page.items.length) return state
  const rows = indexById(state.rows)
  for (const row of page.items) merge(rows, row)
  return { ...state, rows: Object.fromEntries(rows), cursor: page.cursor }
}

// vx-bot/NOTE: Store implementations commit each transform atomically against the latest local state.
export interface TodoStore {
  read(): Promise<TodoSnapshot>
  update(transform: (latest: TodoSnapshot) => TodoSnapshot): Promise<void>
}

export interface TodoService {
  mutate(request: TodoWrite): Promise<TodoReply>
  changes(scope: TodoScope, after: number): Promise<ChangePage>
}

export const syncTodos = async (
  store: TodoStore,
  service: TodoService,
  scope: TodoScope,
  active: () => boolean,
  budget = 32
) => {
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > 256)
    throw new Error('Invalid Todo sync budget')
  const guard = (snapshot: TodoSnapshot) => {
    if (!active()) throw new Error('Todo session has ended')
    checkScope(snapshot, scope)
    return snapshot
  }
  let pages = 0
  // vx-bot/NOTE: The next queued write depends on the version acknowledged by the previous one.
  const drain = async (count: number): Promise<number> => {
    if (count === budget) return count
    const current = guard(await store.read())
    const [write] = pendingWrites(current, scope)
    if (!write) return count
    const reply = await service.mutate(write)
    guard(current)
    await store.update(latest => settleWrite(guard(latest), write, reply))
    return drain(count + 1)
  }
  const writes = await drain(0)

  while (pages < budget) {
    const current = guard(await store.read())
    const { cursor } = current
    const page = await service.changes(scope, cursor)
    guard(current)
    await store.update(latest =>
      applyChanges(guard(latest), scope, cursor, page)
    )
    pages++
    if (!page.more) {
      const final = guard(await store.read())
      return { writes, pages, more: pendingWrites(final, scope).length > 0 }
    }
  }
  return { writes, pages, more: true }
}

type TodoHttpReply = Promise<{ status: number; json(): Promise<unknown> }>
type TodoHttp = (path: string, body?: TodoMutation) => TodoHttpReply
type Client = TodoScope & {
  applyMutation(body: TodoMutation): TodoHttpReply
  listChanges(after: number): TodoHttpReply
}

// vx-bot/NOTE: The loopback Go example serves one disposable workspace. Never attach tenant credentials to this transport.
export const referenceScope: TodoScope = Object.freeze({
  accountId: 'tester',
  workspaceId: 'disposable'
})

const record = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const checkRow = (item: TodoRow) => {
  if (
    !record(item) ||
    typeof item.title !== 'string' ||
    !item.title.trim() ||
    [...item.title].length > 200 ||
    /[\ud800-\udfff]/u.test(item.title) ||
    typeof item.done !== 'boolean' ||
    typeof item.deleted !== 'boolean' ||
    !validTime(item.client_created_at) ||
    (item.server_created_at !== undefined &&
      !validTime(item.server_created_at)) ||
    !Number.isSafeInteger(item.version) ||
    item.version < 1
  )
    throw new Error('Invalid Todo response')
  checkId(item.resource_id)
}

const wireRow = (value: unknown): TodoRow => {
  const item = value as TodoRow
  checkRow(item)
  if (item.server_created_at === undefined || Object.keys(item).length !== 7)
    throw new Error('Invalid Todo response')
  return item
}

// vx-bot/NOTE: A sync may replay any queued edit. Check the entire snapshot before exposing even the first task.
const confirmRows = (state: TodoSnapshot, accept: (id: string) => void) => {
  const saved = new Map<string, TodoRow>()
  for (const [key, entry] of Object.entries(state.rows)) {
    if (!entry || !record(entry)) throw new Error('Missing confirmed task')
    const { row, operationId } = entry
    checkRow(row)
    if (key !== row.resource_id) throw new Error('Mismatched confirmed task')
    if (operationId !== undefined) accept(operationId)
    saved.set(key, row)
  }
  return saved
}

const checkQueue = (
  state: TodoSnapshot,
  saved: Map<string, TodoRow>,
  accept: (id: string) => void
) => {
  const tails = new Map<string, TodoMutation>()
  for (const task of state.queue) {
    checkRow(task)
    accept(task.operation_id)
    const prior = tails.get(task.resource_id)
    if (
      Object.keys(task).length !== 8 ||
      task.server_created_at !== undefined ||
      !Number.isSafeInteger(task.base_version) ||
      task.base_version < 0 ||
      task.version !== task.base_version + 1
    )
      throw new Error('Invalid queued edit')
    // vx-bot/NOTE: A newer remote version can arrive while a local edit is pending or blocked.
    if (prior) {
      if (
        prior.deleted ||
        prior.version !== task.base_version ||
        prior.client_created_at !== task.client_created_at
      )
        throw new Error('Invalid operation chain')
    } else if (task.base_version > (saved.get(task.resource_id)?.version ?? 0))
      throw new Error('Missing confirmed version')
    tails.set(task.resource_id, task)
  }
  for (const [key, reason] of Object.entries(state.blocked)) {
    if (!tails.has(key) || (reason !== 400 && reason !== 409 && reason !== 422))
      throw new Error('Invalid blocked edit')
  }
}

export const readTodoSnapshot = (
  value: unknown,
  scope: TodoScope
): TodoSnapshot => {
  const state = value as TodoSnapshot
  if (
    !record(state) ||
    !record(state.scope) ||
    typeof state.scope.accountId !== 'string' ||
    !state.scope.accountId.trim() ||
    typeof state.scope.workspaceId !== 'string' ||
    !state.scope.workspaceId.trim() ||
    !record(state.rows) ||
    !record(state.blocked) ||
    !Array.isArray(state.queue) ||
    !Number.isSafeInteger(state.cursor) ||
    state.cursor < 0
  )
    throw new Error('Invalid Todo snapshot')
  checkScope(state, scope)
  const ids = new Set<string>()
  const accept = (id: string) => {
    checkId(id)
    if (ids.has(id)) throw new Error('Repeated operation')
    ids.add(id)
  }
  const saved = confirmRows(state, accept)
  checkQueue(state, saved, accept)
  return state
}

export const referenceService = (request: TodoHttp): TodoService =>
  workspaceService(referenceScope, {
    ...referenceScope,
    applyMutation: body => request('/api/mutations', body),
    listChanges: after => request('/api/changes?after=' + after)
  })

export class TodoAccessError extends Error {
  status: 401 | 403

  constructor(status: 401 | 403) {
    super(status === 401 ? 'Sign in again' : 'Workspace access denied')
    this.name = 'TodoAccessError'
    this.status = status
    Object.freeze(this)
  }
}

const checkAccess = (status: number) => {
  if (status === 401 || status === 403) throw new TodoAccessError(status)
}

// vx-bot/NOTE: Bind a client once per authenticated session. Never select a tenant using the outgoing payload.
export const workspaceService = (
  { accountId, workspaceId }: TodoScope,
  client: Client
): TodoService => {
  if (client.accountId !== accountId || client.workspaceId !== workspaceId)
    throw new Error('Mismatched Todo client')
  const check = (scope: TodoScope) => {
    if (scope.accountId !== accountId || scope.workspaceId !== workspaceId)
      throw new Error('Wrong Todo session for workspace ' + workspaceId)
  }
  return {
    async mutate(write) {
      check(write.scope)
      const response = await client.applyMutation(write.body)
      const { status } = response
      checkAccess(status)
      if (status === 400 || status === 422) return { status }
      if (status === 409) {
        const body = await response.json()
        if (
          !body ||
          typeof body !== 'object' ||
          Object.keys(body).length !== 1 ||
          !('current' in body)
        )
          throw new Error('Invalid Todo conflict')
        return { status, current: wireRow(body.current) }
      }
      if (status !== 200) throw new Error('Sync unavailable')
      return { status, row: wireRow(await response.json()) }
    },
    async changes(scope, after) {
      check(scope)
      if (!Number.isSafeInteger(after) || after < 0)
        throw new Error('Invalid Todo cursor')
      const response = await client.listChanges(after)
      checkAccess(response.status)
      if (response.status !== 200) throw new Error('Sync unavailable')
      const page = (await response.json()) as ChangePage
      if (
        !page ||
        !Array.isArray(page.items) ||
        typeof page.more !== 'boolean' ||
        page.items.length > 100 ||
        Object.keys(page).length !== 3
      )
        throw new Error('Invalid Todo page')
      checkPageCursor(after, page)
      return { ...page, items: page.items.map(wireRow) }
    }
  }
}

// vx-bot/NOTE: A worker owns one store and one identity for its lifetime. Await close() before changing either.
export const workspaceSync = (
  store: TodoStore,
  scope: TodoScope,
  client: Client,
  expiresAt: number
) => {
  if (!Number.isSafeInteger(expiresAt))
    throw new Error('Invalid session expiry')
  const bound = { accountId: scope.accountId, workspaceId: scope.workspaceId }
  const service = workspaceService(bound, client)
  let stopped: Error | undefined
  let running: ReturnType<typeof syncTodos> | undefined
  const active = () => {
    if (Date.now() >= expiresAt) stopped ??= new TodoAccessError(401)
    return !stopped
  }
  const run = async () => {
    if (!active()) throw stopped
    try {
      return await syncTodos(store, service, bound, active)
    } catch (error) {
      if (error instanceof TodoAccessError) stopped ??= error
      throw stopped ?? error
    } finally {
      running = undefined
    }
  }
  return {
    sync: () => {
      if (!active()) return Promise.reject(stopped)
      return (running ??= run())
    },
    close: async () => {
      stopped ??= new Error('Todo session has ended')
      await running?.catch(() => undefined)
    }
  }
}
