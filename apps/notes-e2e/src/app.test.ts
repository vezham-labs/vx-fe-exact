import type { Request } from '@playwright/test'

import { expect, test } from '@vezham/config/playwright/test'

test('write offline, format, pin, find, trash and restore a local note', async ({
  page,
  context
}) => {
  // vx-bot/NOTE: Edge reports favicon and pinned-tab requests as 'other'. Wait for
  // those requests as well as the editor assets before taking the page offline.
  const pending = new Set<Request>()
  page.on('request', request => {
    if (
      ['font', 'image', 'manifest', 'other', 'script', 'stylesheet'].includes(
        request.resourceType()
      )
    )
      pending.add(request)
  })
  page.on('requestfinished', request => pending.delete(request))
  page.on('requestfailed', request => pending.delete(request))
  await page.goto('/')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  await button('New note').click()
  const title = page.getByRole('textbox', { name: 'Title', exact: true })
  await title.fill('   ')
  await expect(button('Save')).toBeDisabled()
  await title.fill('  Ferry times  ')
  await page.getByRole('combobox', { name: 'Folder' }).fill('Trips')
  const body = page.getByRole('textbox', { name: 'Note body' })
  await body.fill('Meet at the pier')
  await body.selectText()
  await button('Bold').click()
  await button('Preview').click()
  await expect(page.locator('article strong')).toHaveText('Meet at the pier')

  await expect.poll(() => pending.size).toBe(0)
  await context.setOffline(true)
  await button('Save').click()
  await expect(page.getByRole('heading', { name: 'Ferry times' })).toBeVisible()
  await button('Pin').click()
  await expect(button('Unpin')).toBeVisible()
  await context.setOffline(false)
  await page.reload()
  await page.getByRole('button', { name: /^Trips/ }).click()
  const search = page.getByRole('searchbox', { name: 'Search notes' })
  await search.fill('jetty')
  await expect(page.getByText('No matching notes.')).toBeVisible()
  await search.fill('PIER')
  await page.getByRole('button', { name: /Ferry times/ }).click()
  await button('Edit').click()
  await body.fill('Unsaved')
  await button('Cancel').click()
  await expect(page.locator('article strong')).toHaveText('Meet at the pier')
  await button('Move to Trash').click()
  await page.getByRole('button', { name: /^Trash/ }).click()
  await page.getByRole('button', { name: /Ferry times/ }).click()
  await button('Restore').click()
  await page.getByRole('button', { name: /^Pinned/ }).click()
  await expect(page.getByRole('button', { name: /Ferry times/ })).toBeVisible()
})

test('restore focus when leaving the editor by keyboard', async ({ page }) => {
  await page.goto('/')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const title = page.getByRole('textbox', { name: 'Title' })
  await button('New note').press('Enter')
  await expect(title).toBeFocused()
  await button('Cancel').press('Enter')
  await expect(button('New note')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(title).toBeFocused()
  await page.keyboard.type('Keyboard note')
  const body = page.getByRole('textbox', { name: 'Note body' })
  await body.press('Control+s')
  await expect(button('Edit')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(title).toBeFocused()
  await button('Cancel').press('Enter')
  await expect(button('Edit')).toBeFocused()
})

test('preserve narrow editor input and allow a stale tab to save a copy', async ({
  page,
  context
}) => {
  await page.setViewportSize({ width: 390, height: 810 })
  await page.goto('/')
  const create = page.getByRole('button', { name: 'New note' })
  const brand = page.getByRole('heading', { name: 'Vezham Notes' })
  await expect(brand).toBeVisible()
  await expect(create).toBeInViewport({ ratio: 1 })
  const titleEnd = await brand.evaluate(el => el.getBoundingClientRect().right)
  const buttonStart = await create.evaluate(
    el => el.getBoundingClientRect().left
  )
  expect(titleEnd).toBeLessThan(buttonStart)
  await create.click()
  const title = page.getByRole('textbox', { name: 'Title' })
  await title.fill('Minutes')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await title.fill('My revision')
  await page.setViewportSize({ width: 980, height: 720 })
  await expect(title).toHaveValue('My revision')
  const other = await context.newPage()
  await other.goto(page.url())
  await other.getByRole('button', { name: /Minutes/ }).click()
  await other.getByRole('button', { name: 'Edit', exact: true }).click()
  await other.getByRole('textbox', { name: 'Title' }).fill('Team revision')
  await other.getByRole('button', { name: 'Save', exact: true }).click()
  await page.bringToFront()
  await page.getByRole('button', { name: 'Save a copy' }).click()
  await expect(
    page.getByRole('button', { name: /Team revision/ })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /My revision/ })).toBeVisible()
  await other.close()
})

test('keep selection, locks and edited titles current while filtering notes', async ({
  page
}) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await page.goto('/')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const list = page.getByRole('region', { name: 'Notes' })
  const first = list.getByRole('button', { name: /Budget draft/ })
  const second = list.getByRole('button', { name: /Budget final/ })
  const search = page.getByRole('searchbox', { name: 'Search notes' })
  const title = page.getByRole('textbox', { name: 'Title', exact: true })
  for (const name of ['Budget draft', 'Budget final']) {
    await button('New note').click()
    await title.fill(name)
    await button('Save').click()
    await expect(page.getByRole('heading', { name })).toBeVisible()
  }
  await search.fill('budget')
  await expect(second).toHaveAttribute('aria-pressed', 'true')
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(second).toHaveAttribute('aria-pressed', 'false')
  await search.fill('budget d')
  await expect(second).toHaveCount(0)
  await search.clear()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await button('Edit').click()
  await expect(first).toBeDisabled()
  await expect(second).toBeDisabled()
  await title.fill('Budget approved')
  await button('Save').click()
  await expect(first).toHaveCount(0)
  await expect(
    list.getByRole('button', { name: /Budget approved/ })
  ).toHaveAttribute('aria-pressed', 'true')
  await second.click()
  await expect(
    page.getByRole('heading', { name: 'Budget final' })
  ).toBeVisible()
})
