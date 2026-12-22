import assert from 'node:assert/strict'

export const connectedApps = {
  todos: {
    title: 'Connected Todos',
    db: 'connected.db',
    files: [
      'connected.ts',
      'lab-session.ts',
      'generated/workspace.generated.ts'
    ]
  },
  reminders: {
    title: 'Shared Reminders',
    db: 'shared-reminders.db',
    files: ['index.ts', 'workspace.ts']
  }
}

// vx-bot/NOTE: Only the isolated Todos lab may opt into the local identity broker.
export const connectedAdapter = (source, product, origin, workspaces) => {
  assert(Object.hasOwn(connectedApps, product))
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/)
  assert(Number(new URL(origin).port) >= 1024)
  assert.equal(source.split('LAB_ORIGIN').length, 2)
  if (product === 'todos') {
    const marker = 'const workspaceMode = false'
    assert.equal(source.split(marker).length, 2)
    if (workspaces)
      source = source.replace(marker, 'const workspaceMode = true')
  } else assert(!workspaces, 'Only Todos supports workspace sessions')
  return source.replace('LAB_ORIGIN', origin)
}
