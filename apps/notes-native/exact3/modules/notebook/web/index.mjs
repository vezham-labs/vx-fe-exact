const table = 'notebooks'
const key = 'personal'
const access = async change => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('app.vezham.notes', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(table)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(table, change ? 'readwrite' : 'readonly')
      const store = tx.objectStore(table)
      const request = store.get(key)
      let result
      request.onsuccess = () => {
        try {
          const previous =
            request.result === undefined ? '' : JSON.stringify(request.result)
          if (typeof previous !== 'string') throw new Error('Invalid notebook')
          result = change ? previous === change.previous : previous
          if (change && result) store.put(JSON.parse(change.next), key)
        } catch {
          tx.abort()
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export const readBook = async () => access()
export const writeBook = async change => access(change)
