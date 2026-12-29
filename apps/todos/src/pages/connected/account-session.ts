import {
  TodoAccessError,
  type TodoStore,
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
  return { subject: data.subject, generation }
}

export const accountLogin = async (signal: AbortSignal) => {
  const { subject, generation } = await readLogin(signal)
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
    const client = todoWorkspaceClient(workspaceId, {
      accountId: subject,
      send: (path, body) => send(path, body)
    })
    // vx-bot/NOTE: Authenticate the workspace and validate its first page
    // before opening the local database, including after a reload.
    const service = workspaceService(scope, client)
    await service.changes(scope, 0)
    await current()
    const expiresAt = Date.now() + 15 * 60 * 1000
    const assertActive = () => {
      if (signal.aborted || Date.now() >= expiresAt) throw invalid()
    }
    assertActive()
    return {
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
