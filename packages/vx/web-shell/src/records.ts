// vx-bot/NOTE: Validate both sides inside a single IndexedDB transaction. Missing and corrupt records differ.
export const transaction = <T>(
  db: IDBDatabase,
  tableName: string,
  key: string,
  initial: () => T,
  decode: (value: unknown) => T,
  transform?: (previous: T) => T,
  active: () => boolean = () => true
) =>
  new Promise<{ value: T; written: boolean }>((resolve, reject) => {
    if (!active()) throw Error('access')
    const tx = db.transaction(tableName, transform ? 'readwrite' : 'readonly')
    const table = tx.objectStore(tableName)
    const request = table.openCursor(key)
    let value: T
    let written = false
    tx.onabort = () => reject(tx.error ?? Error('storage'))
    tx.oncomplete = () => {
      if (!active()) reject(Error('access'))
      else resolve({ value, written })
    }
    request.onsuccess = () => {
      try {
        if (!active()) throw Error('access')
        const current = request.result
          ? decode(request.result.value)
          : initial()
        value = transform ? transform(current) : current
        if (value !== current) {
          table.put(decode(value), key)
          written = true
        }
      } catch (error) {
        tx.abort()
        reject(error)
      }
    }
  })
