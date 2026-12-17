import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

import { macSession } from '../../../vx/tools/native/connected-mac.mjs'

export { buildMac } from '../../../vx/tools/native/connected-mac.mjs'

export const crossClient = async ({
  app,
  folder,
  one,
  synced,
  refresh,
  button,
  checked,
  feed,
  expect
}) => {
  const name = 'cross-' + randomUUID()
  const start = first => macSession({ app, folder, name, first })
  await one
    .getByRole('textbox', { name: 'New todo' })
    .fill('Shared from the browser')
  await button(one, 'Add').click()
  await expect.poll(async () => (await feed()).cursor).toBe(7)
  await synced(one)
  let native
  try {
    native = await start(true)
    assert.equal((await native.read()).items.length, 0)
    const received = await native.act('sync')
    assert.equal(received.cursor, 7, received.message)
    const task = received.items.find(
      item => item.title === 'Shared from the browser'
    )
    assert(task && !task.done)
    const queued = await native.act('toggle-' + task.id)
    assert.equal(queued.pending, 1)
    assert(queued.items.find(item => item.id === task.id)?.done)
    await native.close()
    native = await start(false)
    const before = await native.read()
    assert.equal(before.pending, 1, before.message)
    assert.equal((await feed()).cursor, 7)
    assert.equal((await native.act('sync')).pending, 0)
    assert.equal((await feed()).cursor, 8)
    await refresh(one)
    await expect(checked(one, task.title)).toBeChecked()
    await button(one, 'Delete ' + task.title).click()
    await expect.poll(async () => (await feed()).cursor).toBe(9)
    await native.close()
    native = await start(false)
    const after = await native.act('sync')
    assert.equal(after.cursor, 9, after.message)
    assert.equal(
      after.items.some(item => item.id === task.id),
      false
    )
    console.log(
      'PASS web creation, dedicated Exact macOS completion, SQLite restart and deletion convergence'
    )
  } finally {
    await native?.close()
  }
}
