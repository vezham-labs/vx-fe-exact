import type { ChangePage, TodoRow, TodoService } from '@vx/todos/connected'

// vx-bot/NOTE: The disposable Go reference has one workspace. It is reachable only via the local test server.
export const scope = { accountId: 'tester', workspaceId: 'disposable' }
const url = (path: string) => {
  if (
    window.location.hostname !== '127.0.0.1' &&
    window.location.hostname !== 'localhost'
  )
    throw new Error('This example needs the local Todo server')
  return '/api/' + path
}

const row = (value: unknown): TodoRow => {
  if (!value || typeof value !== 'object') throw new Error('Missing Todo')
  const item = value as TodoRow
  if (
    typeof item.resource_id !== 'string' ||
    typeof item.title !== 'string' ||
    !item.title.trim() ||
    [...item.title].length > 200 ||
    typeof item.done !== 'boolean' ||
    typeof item.deleted !== 'boolean' ||
    typeof item.client_created_at !== 'string' ||
    !Number.isFinite(Date.parse(item.client_created_at)) ||
    !Number.isSafeInteger(item.version) ||
    item.version < 1
  )
    throw new Error('Invalid Todo response')
  return item
}
export const service: TodoService = {
  async mutate(write) {
    const response = await fetch(url('mutations'), {
      method: 'POST',
      body: JSON.stringify(write.body),
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    })
    const { status } = response
    if (status === 400 || status === 422) return { status }
    if (status === 409)
      return { status, current: row((await response.json()).current) }
    if (status !== 200) throw new Error('Sync unavailable')
    return { status, row: row(await response.json()) }
  },
  async changes(_scope, after) {
    const response = await fetch(url('changes?after=' + after), {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    })
    if (response.status !== 200) throw new Error('Sync unavailable')
    const page: ChangePage = await response.json()
    if (
      !Array.isArray(page.items) ||
      typeof page.more !== 'boolean' ||
      page.items.length > 100
    )
      throw new Error('Invalid Todo page')
    return { ...page, items: page.items.map(row) }
  }
}
