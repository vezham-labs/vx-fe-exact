import {
  TodoAccessError,
  type TodoStore,
  applyChanges,
  emptySnapshot,
  visibleTodos,
  workspaceService,
  workspaceSync
} from '@vx/todos/connected'
import { todoWorkspaceClient } from '@vx/todos/workspace'

const header = 'Exact-Login'
const invalid = () => new TodoAccessError(401)
const noStore = (reply: Response) =>
  reply.headers
    .get('Cache-Control')
    ?.split(',')
    .some(value => value.trim().toLowerCase() === 'no-store')

const request = (path: string, signal: AbortSignal, init?: RequestInit) =>
  fetch(new URL(path, window.location.origin), {
    ...init,
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])
  })

// vx-bot/NOTE: This identifier detects a changed cookie. Only the server
// has the Go bearer. Keep the identifier out of storage and UI state.
const readLogin = async (signal: AbortSignal) => {
  const started = Date.now()
  const reply = await request('/auth/session', signal)
  const generation = reply.headers.get(header)
  if (reply.status !== 200 || !noStore(reply) || !generation) throw invalid()
  const data: unknown = await reply.json()
  if (
    !data ||
    typeof data !== 'object' ||
    !('subject' in data) ||
    typeof data.subject !== 'string' ||
    !('state' in data) ||
    !('error' in data) ||
    data.error !== ''
  )
    throw invalid()
  const signedIn = data.state === 'signed-in'
  if (
    signedIn
      ? !/^[a-z][a-z0-9-]{0,62}$/.test(data.subject) ||
        !/^[A-Za-z0-9_-]{22,128}$/.test(generation)
      : data.state !== 'signed-out' ||
        data.subject !== '' ||
        generation !== 'none'
  )
    throw invalid()
  // vx-bot/NOTE: Count the round trip against the remaining lifetime.
  // A short server session must close the editor even when offline.
  const lifetime = reply.headers.get('Vx-Session-Remaining-Ms') ?? ''
  if (
    signedIn &&
    (!/^[1-9][0-9]{0,5}$/.test(lifetime) || Number(lifetime) > 900000)
  )
    throw invalid()
  return {
    subject: data.subject,
    generation,
    recheck: signedIn && reply.headers.get('Vx-Session-Recheck') === '1',
    expiresAt: started + Number(lifetime)
  }
}

export const accountLogin = async (signal: AbortSignal, workspace: string) => {
  const { subject, generation, expiresAt, recheck } = await readLogin(signal)
  const send = async (
    path: string,
    body?: unknown,
    action?: string,
    owner = signal
  ) => {
    const reply = await request(path, owner, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        [header]: generation,
        ...(action ? { 'X-Exact-Account': action } : {}),
        // vx-bot/NOTE: The URL fragment never reaches the server. This names
        // only the return screen. The API checks membership after sign-in.
        ...(action === 'exactSignIn' ? { 'X-Vx-Workspace': workspace } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: JSON.stringify(body)
    })
    if (reply.headers.get(header) !== generation || !noStore(reply)) {
      await reply.body?.cancel().catch(() => undefined)
      throw invalid()
    }
    return reply
  }
  const current = async () => {
    const next = await readLogin(signal)
    if (next.generation !== generation || next.subject !== subject)
      throw invalid()
  }
  const change = async (owner: AbortSignal) => {
    const reply = await send(
      subject ? '/auth/sign-out' : '/auth/sign-in',
      {},
      subject ? 'exactSignOut' : 'exactSignIn',
      owner
    )
    if (reply.status !== 200) throw invalid()
    const outcome = await reply.json()
    owner.throwIfAborted()
    if (outcome?.ok !== true) throw invalid()
    if (outcome.location !== undefined) {
      const path = outcome.location
      if (subject || typeof path !== 'string' || !path.startsWith('/auth/'))
        throw invalid()
      const url = new URL(path, window.location.origin)
      if (
        url.origin !== window.location.origin ||
        !url.pathname.startsWith('/auth/')
      )
        throw invalid()
      window.location.assign(url.href)
      return
    }
    const next = await readLogin(owner)
    if (Boolean(next.subject) === Boolean(subject)) throw invalid()
  }
  const open = async (workspaceId: string) => {
    if (!subject) throw invalid()
    const scope = Object.freeze({ accountId: subject, workspaceId })
    const grant: { role?: 'editor' | 'reader' } = {}
    const client = todoWorkspaceClient(workspaceId, {
      accountId: subject,
      async send(path, body) {
        const reply = await send(path, body)
        if (body === undefined && reply.status === 200) {
          const role = reply.headers.get('Vx-Workspace-Role')
          if (
            (role !== 'editor' && role !== 'reader') ||
            (grant.role && grant.role !== role)
          ) {
            await reply.body?.cancel().catch(() => undefined)
            throw invalid()
          }
          grant.role = role
        }
        return reply
      }
    })
    // vx-bot/NOTE: Authenticate the workspace and validate its first page
    // before opening the local database, including after a reload.
    const service = workspaceService(scope, client)
    const first = await service.changes(scope, 0)
    const assertActive = () => {
      if (signal.aborted || Date.now() >= expiresAt) throw invalid()
    }
    // vx-bot/NOTE: A valid login can lose access to this workspace.
    // Keep the idle read cursor separate so only sync consumes changes.
    let probeCursor = first.cursor
    const checkAccess = async () => {
      assertActive()
      if (recheck) await current()
      assertActive()
      const page = await service.changes(scope, probeCursor)
      assertActive()
      probeCursor = page.cursor
    }
    // vx-bot/NOTE: A reader must never open the editor's local database,
    // including drafts queued before a downgrade. Read all pages in memory.
    if (grant.role === 'reader') {
      let page = first
      let snapshot = applyChanges(emptySnapshot(scope), scope, 0, page)
      while (page.more) {
        assertActive()
        const after = snapshot.cursor
        page = await service.changes(scope, after)
        snapshot = applyChanges(snapshot, scope, after, page)
      }
      await current()
      assertActive()
      probeCursor = snapshot.cursor
      return {
        role: 'reader' as const,
        checkAccess,
        scope,
        expiresAt,
        list: visibleTodos(snapshot, scope)
      }
    }
    if (grant.role !== 'editor') throw invalid()
    await current()
    assertActive()
    return {
      role: 'editor' as const,
      checkAccess,
      scope,
      expiresAt,
      account: true as const,
      assertActive,
      async sync(store: TodoStore) {
        assertActive()
        // vx-bot/NOTE: A login or membership may have changed offline.
        // Validate the first read before sending any private body in this
        // batch. Only the normal pull after writes may advance the cursor.
        let verified = false
        const worker = workspaceSync(
          store,
          scope,
          {
            ...client,
            async applyMutation(body) {
              if (!verified) {
                const { cursor } = await store.read()
                assertActive()
                await service.changes(scope, cursor)
                verified = true
              }
              assertActive()
              return client.applyMutation(body)
            }
          },
          expiresAt
        )
        const stop = () => void worker.close()
        signal.addEventListener('abort', stop, { once: true })
        try {
          const result = await worker.sync()
          assertActive()
          return result
        } finally {
          signal.removeEventListener('abort', stop)
        }
      }
    }
  }
  return { subject, change, open, current }
}
