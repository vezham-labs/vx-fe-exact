export const workshop = count => ({
  revision: count,
  items: Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    version: i + 1,
    title: 'Workshop ' + (i + 1),
    body: 'A synthetic meeting note for the release pilot. '.repeat(6),
    folder: 'Project ' + (i % 10),
    pinned: false,
    trashed: false
  }))
})

export const seedBook = book =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('app.vezham.notes', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('notebooks')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('notebooks', 'readwrite')
      tx.objectStore('notebooks').put(book, 'personal')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
