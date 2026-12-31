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
import { accountSession } from '@vx/web-shell/session'

const invalid = () => new TodoAccessError(401)
export const accountLogin = async (signal: AbortSignal, workspace: string) => {
  const login = await accountSession(signal, workspace, invalid)
  const { subject, expiresAt, recheck, current, assertActive } = login
  const change = async (owner: AbortSignal) => {
    const url = await login.change(owner)
    if (url) window.location.assign(url.href)
  }
  const open = async (workspaceId: string) => {
    if (!subject) throw invalid()
    const scope = Object.freeze({ accountId: subject, workspaceId })
    const grant: { role?: 'editor' | 'reader' } = {}
    const client = todoWorkspaceClient(workspaceId, {
      accountId: subject,
      async send(path, body) {
        const reply = await login.request(path, JSON.stringify(body))
        if (body === undefined && reply.status === 200) {
          grant.role = login.role(reply, grant.role)
        }
        return reply
      }
    })
    // vx-bot/NOTE: Authenticate the workspace and validate its first page
    // before opening the local database, including after a reload.
    const service = workspaceService(scope, client)
    const first = await service.changes(scope, 0)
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
