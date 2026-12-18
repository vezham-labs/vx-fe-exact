import {
  type Change,
  type Outcome,
  change,
  emptyBook,
  restoreBook
} from '@vx/notes'

const store = 'notebooks'
const key = 'personal'
const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('app.vezham.notes', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

// vx-bot/NOTE: Read and validate the last committed revision inside the same transaction as the edit.
export const access = async (command?: Change) => {
  const database = await open()
  try {
    return await new Promise<Outcome>((resolve, reject) => {
      const tx = database.transaction(store, command ? 'readwrite' : 'readonly')
      const notes = tx.objectStore(store)
      const request = notes.get(key)
      let result: Outcome
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => resolve(result)
      request.onsuccess = () => {
        try {
          const book =
            request.result === undefined
              ? emptyBook()
              : restoreBook(request.result)
          result = command
            ? change(book, command)
            : { book, saved: false, id: 0, message: '' }
          if (result.saved) notes.put(result.book, key)
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
    })
  } finally {
    database.close()
  }
}
