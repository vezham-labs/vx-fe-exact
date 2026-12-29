import { readTodoSnapshot } from '@vx/todos/connected'

// vx-bot/NOTE: Keep the original keys and rows usable by the restore client.
const addScopeIndex = (open: IDBOpenDBRequest, version: number) => {
  const tx = open.transaction
  if (!tx) throw new Error('Missing Todo upgrade transaction')
  if (version === 1 && !open.result.objectStoreNames.contains('snapshots')) {
    tx.abort()
    return
  }
  const table =
    version === 0
      ? open.result.createObjectStore('snapshots')
      : tx.objectStore('snapshots')
  if (
    table.keyPath !== null ||
    table.autoIncrement ||
    table.indexNames.contains('byScope')
  ) {
    tx.abort()
    return
  }
  table.createIndex('byScope', ['scope.accountId', 'scope.workspaceId'], {
    unique: true
  })
  // vx-bot/NOTE: Invalid or missing fields can be skipped by IndexedDB when populating an index.
  const rows = table.openCursor()
  rows.onsuccess = () => {
    const row = rows.result
    if (!row) return
    try {
      const { scope } = readTodoSnapshot(row.value, row.value?.scope)
      if (row.key !== JSON.stringify([scope.accountId, scope.workspaceId]))
        throw new Error('Wrong Todo scope')
    } catch {
      tx.abort()
      return
    }
    row.continue()
  }
}

const compatible = (db: IDBDatabase) => {
  if (db.version !== 2 || !db.objectStoreNames.contains('snapshots'))
    return false
  const table = db.transaction('snapshots').objectStore('snapshots')
  if (table.keyPath !== null || table.autoIncrement) return false
  if (!table.indexNames.contains('byScope')) return false
  const index = table.index('byScope')
  return (
    index.unique &&
    Array.isArray(index.keyPath) &&
    index.keyPath.length === 2 &&
    index.keyPath[0] === 'scope.accountId' &&
    index.keyPath[1] === 'scope.workspaceId'
  )
}

export const openDatabase = (retire: () => void, account = false) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(
      account ? 'vx.todos.account' : 'vx.todos.lab',
      2
    )
    let blocked = false
    open.onblocked = () => {
      blocked = true
      reject(new DOMException('Close older Todos tabs', 'BlockedError'))
    }
    open.onupgradeneeded = event => {
      if (blocked) open.transaction?.abort()
      else addScopeIndex(open, event.oldVersion)
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      if (blocked || !compatible(db)) {
        db.close()
        reject(new Error('Unsupported Todo database'))
        return
      }
      db.onversionchange = () => {
        db.close()
        retire()
      }
      resolve(db)
    }
  })
