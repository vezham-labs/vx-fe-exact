import {
  TodoAccessError,
  type TodoScope,
  type TodoStore,
  workspaceService,
  workspaceSync
} from './connected'
import { todoWorkspaceClient } from './generated/workspace.generated'

type Request = (
  path: string,
  options: {
    method: 'POST' | 'GET'
    headers: Record<string, string>
    body?: string
  }
) => Promise<{ status: number; json(): Promise<unknown> }>

export const labProfiles = [
  { accountId: 'alice', workspaceId: 'north', label: 'Alice · North' },
  { accountId: 'alice', workspaceId: 'south', label: 'Alice · South' },
  { accountId: 'bob', workspaceId: 'north', label: 'Bob · North' }
] as const

const sessionPath = '/__vx/todos/session'
const requestFor =
  (send: Request, ticket?: string) => (path: string, body?: unknown) =>
    send(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'x-vx-lab': 'todos',
        ...(ticket ? { authorization: 'Bearer ' + ticket } : {}),
        ...(body ? { 'content-type': 'application/json' } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    })

// vx-bot/NOTE: Only the loopback fixture issues these disposable sessions. Never persist a ticket.
export const signInLab = async (profile: TodoScope, send: Request) => {
  const match = labProfiles.find(
    p =>
      p.accountId === profile.accountId && p.workspaceId === profile.workspaceId
  )
  if (!match) throw new Error('Unknown local test identity')
  const scope = Object.freeze({
    accountId: match.accountId,
    workspaceId: match.workspaceId
  })
  const issued = Date.now()
  const result = await requestFor(send)(sessionPath, scope)
  if (result.status !== 200) throw new Error('Test sign-in unavailable')
  const data = (await result.json()) as TodoScope & {
    ticket: string
    ttlMs: number
  }
  if (
    !data ||
    data.accountId !== scope.accountId ||
    data.workspaceId !== scope.workspaceId ||
    typeof data.ticket !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.ticket) ||
    !Number.isSafeInteger(data.ttlMs) ||
    data.ttlMs < 1 ||
    data.ttlMs > 900000
  )
    throw new Error('Invalid local session')
  const expiresAt = issued + data.ttlMs
  const request = requestFor(send, data.ticket)
  const client = todoWorkspaceClient(scope.workspaceId, {
    accountId: scope.accountId,
    send: request
  })
  let worker: ReturnType<typeof workspaceSync> | undefined
  let ended: TodoAccessError | undefined
  let closing: Promise<void> | undefined
  const leave = async () => {
    await worker?.close()
    // vx-bot/NOTE: Sign-out is immediate even offline. The fixture enforces its own expiry.
    await request(sessionPath + '/end', {}).catch(() => undefined)
  }
  const close = (cause = new TodoAccessError(401)) => {
    ended ??= cause
    return (closing ??= leave())
  }
  const assertActive = () => {
    if (Date.now() >= expiresAt) void close()
    if (ended) throw ended
  }
  try {
    await workspaceService(scope, client).changes(scope, 0)
    assertActive()
  } catch (error) {
    void close()
    throw error
  }
  return {
    label: match.label,
    scope,
    expiresAt,
    assertActive,
    close,
    async sync(store: TodoStore) {
      assertActive()
      if (worker) throw new Error('Already syncing')
      worker = workspaceSync(store, scope, client, expiresAt)
      try {
        const result = await worker.sync()
        assertActive()
        return result
      } catch (error) {
        if (error instanceof TodoAccessError) void close(error)
        assertActive()
        throw error
      } finally {
        worker = undefined
      }
    }
  }
}

export type LabSession = Awaited<ReturnType<typeof signInLab>>
