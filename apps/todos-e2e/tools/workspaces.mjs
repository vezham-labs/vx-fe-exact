import { expect } from '@playwright/test'
import assert from 'node:assert/strict'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const field = page => page.getByRole('textbox', { name: 'New todo' })
const task = (page, name) => page.getByRole('checkbox', { name, exact: true })
const north = 'Alice · North'
const south = 'Alice · South'
const bob = 'Bob · North'
const status = page => page.locator('.connected__sync [role=status]')
const synced = page => expect(status(page)).toHaveText('Up to date')
const enter = async (page, profile) => {
  await button(page, profile).click()
  await expect(page.getByText(profile, { exact: true })).toBeVisible()
  await synced(page)
}
const leave = async page => {
  await button(page, 'Sign out').click()
  await expect(button(page, north)).toBeEnabled()
  await expect(field(page)).toHaveCount(0)
}
const add = async (page, title) => {
  await field(page).fill(title)
  await button(page, 'Add').click()
  await expect(task(page, title)).toBeVisible()
}
const rows = page =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('vx.todos.lab')
        request.onerror = () =>
          reject(new Error('Could not inspect test storage'))
        request.onsuccess = () => {
          const db = request.result
          const read = db
            .transaction('snapshots')
            .objectStore('snapshots')
            .getAll()
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(new Error('Could not read snapshots'))
        }
      })
  )
export const verifyBrowser = async ({ browser, origin, lab }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  await page.goto(origin + '/connected#workspaces', {
    waitUntil: 'domcontentloaded'
  })
  await enter(page, north)
  await expect(status(page)).toHaveAttribute('data-offline-ready', 'true')
  await context.setOffline(true)
  await add(page, 'Private queue')
  await field(page).fill('Uncommitted draft')
  await leave(page)
  await context.setOffline(false)
  await enter(page, south)
  await expect(field(page)).toHaveValue('')
  await expect(task(page, 'Private queue')).toHaveCount(0)
  await add(page, 'South work')
  await synced(page)
  await leave(page)
  await enter(page, bob)
  await expect(page.getByRole('listitem')).toHaveCount(0)
  assert.equal(
    (await rows(page)).find(r => r.scope.workspaceId === 'north')?.queue.length,
    1
  )
  console.log(
    'PASS browser kept an offline edit private across two identity switches'
  )
  await leave(page)
  lab.dropNext()
  await enter(page, north)
  await expect(task(page, 'Private queue')).toBeVisible()
  await expect(task(page, 'South work')).toHaveCount(0)
  assert.equal(lab.operations.length, 3)
  assert.equal(lab.operations[1], lab.operations[2])
  await leave(page)
  await enter(page, bob)
  await expect(task(page, 'Private queue')).toBeVisible()
  const books = await rows(page)
  assert.equal(books.length, 3)
  assert(books.every(s => s.cursor === 1 && s.queue.length === 0))
  assert(!/ticket|Bearer |[a-f0-9]{64}/.test(JSON.stringify(books)))
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    ),
    false
  )
  console.log(
    'PASS browser used three scoped snapshots, one receipt replay and no persistent ticket'
  )
  lab.revoke('bob', 403)
  await button(page, 'Sync now').click()
  await expect(page.getByRole('alert')).toContainText('removed')
  await expect(task(page, 'Private queue')).toHaveCount(0)
  await enter(page, south)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(button(page, north)).toBeVisible()
  await expect(task(page, 'South work')).toHaveCount(0)
  lab.lifetime(2400)
  await enter(page, south)
  await expect(page.getByRole('alert')).toContainText('expired', {
    timeout: 7500
  })
  await expect(task(page, 'South work')).toHaveCount(0)
  lab.lifetime(300000)
  await enter(page, north)
  await expect(task(page, 'Private queue')).toBeVisible()
  await leave(page)
  console.log(
    'PASS browser cleared tasks on membership loss, reload, sign-out and session expiry'
  )
  return {
    page,
    enter: profile => enter(page, profile),
    task: name => task(page, name),
    leave: () => leave(page)
  }
}
