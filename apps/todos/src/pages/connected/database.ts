// vx-bot/NOTE: The restore client may reopen an upgraded database but must never downgrade it.
const compatible = (db: IDBDatabase) => {
  if (db.version > 2 || !db.objectStoreNames.contains('snapshots')) return false
  const table = db.transaction('snapshots').objectStore('snapshots')
  if (table.keyPath !== null || table.autoIncrement) return false
  if (db.version === 1) return true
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

export const openDatabase = (retire: () => void) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('vx.todos.lab')
    open.onupgradeneeded = () => open.result.createObjectStore('snapshots')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      if (!compatible(db)) {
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
