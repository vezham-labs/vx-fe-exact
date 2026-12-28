import assert from 'node:assert/strict'

import { validate } from './migrate.mjs'

// vx-bot/NOTE: This function runs inside Chromium. A read must never create or upgrade the source database.
const transfer = async ({ legacy, entries }) => {
  const name = legacy ? 'vx.todos.lab' : 'vx.todos.exact3'
  const version = legacy ? 2 : 1
  const scope = ['scope.accountId', 'scope.workspaceId']
  const database = await new Promise((resolve, reject) => {
    const request = entries
      ? indexedDB.open(name, version)
      : indexedDB.open(name)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other Todos tabs'))
    }
    request.onupgradeneeded = event => {
      if (blocked || !entries || event.oldVersion !== 0) {
        request.transaction.abort()
        reject(
          new Error(
            entries
              ? 'Unsupported Todo database'
              : 'Missing Todo source database'
          )
        )
        return
      }
      const table = request.result.createObjectStore('snapshots')
      if (legacy) table.createIndex('byScope', scope, { unique: true })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
  const compatible = store => {
    if (store.keyPath !== null || store.autoIncrement) return false
    if (!legacy) return store.indexNames.length === 0
    if (store.indexNames.length !== 1 || !store.indexNames.contains('byScope'))
      return false
    const index = store.index('byScope')
    return (
      index.unique && JSON.stringify(index.keyPath) === JSON.stringify(scope)
    )
  }
  try {
    if (
      database.version !== version ||
      database.objectStoreNames.length !== 1 ||
      !database.objectStoreNames.contains('snapshots')
    )
      throw new Error('Unsupported Todo database')
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(
        'snapshots',
        entries ? 'readwrite' : 'readonly'
      )
      const store = tx.objectStore('snapshots')
      if (!compatible(store)) {
        tx.abort()
        reject(new Error('Unsupported Todo database'))
        return
      }
      const rows = []
      const expected = new Map()
      const fail = reason => {
        tx.abort()
        reject(new Error(reason))
      }
      tx.oncomplete = () => resolve(rows)
      tx.onabort = () => reject(tx.error ?? new Error('Todo transfer aborted'))
      // vx-bot/NOTE: Check the complete set of keys and values inside the write transaction, before publication.
      const scan = () => {
        const read = store.openCursor()
        read.onsuccess = () => {
          const cursor = read.result
          if (!cursor) {
            if (expected.size) fail('Incomplete Todo import')
            return
          }
          const id = cursor.key
          const body = legacy ? JSON.stringify(cursor.value) : cursor.value
          if (entries && (expected.get(id) !== body || !expected.delete(id))) {
            fail('Todo import mismatch')
            return
          }
          rows.push({ id, body })
          cursor.continue()
        }
      }
      if (!entries) {
        scan()
        return
      }
      const count = store.count()
      count.onsuccess = () => {
        if (count.result) {
          fail('Destination is not empty')
          return
        }
        for (const { id, body } of entries) {
          const value = legacy ? JSON.parse(body) : body
          expected.set(id, legacy ? JSON.stringify(value) : body)
          store.add(value, id)
        }
        scan()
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
  assert(Array.isArray(entries))
  for (const row of entries) validate(row)
  assert.equal(
    new Set(entries.map(row => row.id)).size,
    entries.length,
    'Duplicate workspace'
  )
  await page.evaluate(transfer, { entries, legacy })
  const read = await exportWeb(page, legacy)
  const decoded = rows => new Map(rows.map(row => [row.id, validate(row)]))
  assert.deepEqual(decoded(read), decoded(entries))
}
