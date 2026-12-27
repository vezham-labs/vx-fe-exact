import assert from 'node:assert/strict'

import { validate } from './migrate.mjs'

// vx-bot/NOTE: Only transfer between disposable origins with all writers closed. Never merge two live queues.
const transfer = async ({ legacy, entries }) => {
  const name = legacy ? 'vx.todos.lab' : 'vx.todos.exact3'
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, legacy ? 2 : 1)
    request.onblocked = () => reject(new Error('Close other Todos tabs'))
    request.onupgradeneeded = event => {
      if (event.oldVersion !== 0) {
        request.transaction.abort()
        return
      }
      const table = request.result.createObjectStore('snapshots')
      if (legacy)
        table.createIndex('byScope', ['scope.accountId', 'scope.workspaceId'], {
          unique: true
        })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(
        'snapshots',
        entries ? 'readwrite' : 'readonly'
      )
      const store = tx.objectStore('snapshots')
      const rows = []
      tx.oncomplete = () => resolve(rows)
      tx.onabort = () =>
        reject(tx.error ?? new Error('Destination is not empty'))
      if (entries) {
        const count = store.count()
        count.onsuccess = () => {
          if (count.result) {
            tx.abort()
            return
          }
          for (const { id, body } of entries)
            store.add(legacy ? JSON.parse(body) : body, id)
        }
      } else {
        const read = store.openCursor()
        read.onsuccess = () => {
          const cursor = read.result
          if (!cursor) return
          rows.push({
            id: cursor.key,
            body: legacy ? JSON.stringify(cursor.value) : cursor.value
          })
          cursor.continue()
        }
      }
    })
  } finally {
    database.close()
  }
}

export const exportWeb = async (page, legacy = false) => {
  const rows = await page.evaluate(transfer, { legacy })
  for (const row of rows) validate(row)
  return rows
}

export const importWeb = async (page, entries, legacy = false) => {
  for (const row of entries) validate(row)
  await page.evaluate(transfer, { entries, legacy })
  const read = await exportWeb(page, legacy)
  const decoded = rows => new Map(rows.map(row => [row.id, validate(row)]))
  assert.deepEqual(decoded(read), decoded(entries))
}
