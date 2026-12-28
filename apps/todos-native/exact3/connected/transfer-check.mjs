import assert from 'node:assert/strict'

import { exportWeb, importWeb } from './web-copy.mjs'

const openStore = ({ name, version, mode }) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version)
    request.onupgradeneeded = () => {
      const table = request.result.createObjectStore('snapshots', {
        autoIncrement: mode === 'automatic'
      })
      if (mode === 'wrong-index')
        table.createIndex('byScope', ['scope.workspaceId', 'scope.accountId'], {
          unique: true
        })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })

const inspect = db =>
  new Promise((resolve, reject) => {
    const count = db.transaction('snapshots').objectStore('snapshots').count()
    count.onsuccess = () => resolve([db.version, count.result])
    count.onerror = () => reject(count.error)
  })

// vx-bot/NOTE: Each origin is disposable. Probe the physical database again after each refused transfer.
export const checkWebTransfer = async (browser, origin, entry) => {
  const run = async test => {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    try {
      await page.goto(origin + '/empty')
      await test(page)
    } finally {
      await page.context().close()
    }
  }
  const name = 'vx.todos.lab'
  const exact = 'vx.todos.exact3'
  await run(async page => {
    const missing = async legacy => {
      await assert.rejects(exportWeb(page, legacy), /Missing Todo source/)
      await assert.rejects(
        importWeb(page, [entry, entry], legacy),
        /Duplicate workspace/
      )
    }
    await Promise.all([missing(false), missing(true)])
    assert.deepEqual(await page.evaluate(() => indexedDB.databases()), [])
  })
  const incompatible = (legacy, mode) =>
    run(async page => {
      const version = legacy ? 2 : 1
      const db = await page.evaluateHandle(openStore, {
        name: legacy ? name : exact,
        version,
        mode
      })
      await assert.rejects(exportWeb(page, legacy), /Unsupported Todo database/)
      await assert.rejects(
        importWeb(page, [entry], legacy),
        /Unsupported Todo database/
      )
      assert.deepEqual(await db.evaluate(inspect), [version, 0])
    })
  await Promise.all([
    incompatible(false, 'automatic'),
    incompatible(true, 'missing-index'),
    incompatible(true, 'wrong-index')
  ])
  await run(async page => {
    const first = await page.evaluateHandle(openStore, { name, version: 1 })
    await assert.rejects(exportWeb(page, true), /Unsupported Todo database/)
    await assert.rejects(
      importWeb(page, [entry], true),
      /Close other Todos tabs/
    )
    await first.evaluate(db => db.close())
    const reopened = await page.evaluateHandle(openStore, { name })
    assert.deepEqual(await reopened.evaluate(inspect), [1, 0])
  })
  await run(async page => {
    const db = await page.evaluateHandle(openStore, { name: exact, version: 1 })
    assert.deepEqual(await exportWeb(page), [])
    // vx-bot/NOTE: Simulate a bad second write inside this throwaway page. Both rows must roll back.
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add
      IDBObjectStore.prototype.add = function (value, key) {
        return add.call(this, key.includes('second') ? '' : value, key)
      }
    })
    const value = JSON.parse(entry.body)
    value.scope.workspaceId = 'second'
    const second = {
      id: JSON.stringify([value.scope.accountId, 'second']),
      body: JSON.stringify(value)
    }
    await assert.rejects(
      importWeb(page, [entry, second]),
      /Todo import mismatch/
    )
    assert.deepEqual(await db.evaluate(inspect), [1, 0])
  })
  console.log(
    'PASS browser transfer refused missing sources, incompatible stores, duplicate scopes, a blocked upgrade and a partial restore'
  )
}
