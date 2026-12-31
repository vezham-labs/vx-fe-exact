import { expect, test } from '@vezham/config/playwright/test'

test('filters a 10,000 contact directory and recovers a local conflict', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.getByText('10,000 contacts', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Leads', exact: true }).click()
  await expect(page.getByText('3,334 contacts', { exact: true })).toBeVisible()
  const search = page.getByRole('searchbox')
  await search.fill('Canopy')
  await expect(page.getByText('667 contacts', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: /^Mira Rao(?: Canopy)?$/ }).click()
  await expect(page).toHaveURL(/#\/north\/1$/)
  const panel = page.getByRole('complementary')
  await panel.getByRole('textbox').fill('Send quote')
  await panel.getByText('Save offline').click()
  await panel.getByText('Attach .txt').click()
  await panel.getByText('Test conflict').click()
  await page.reload()
  await expect(panel.getByText('Send quote', { exact: true })).toBeVisible()
  await panel.getByText('Use remote').click()
  await expect(panel.getByText('Follow up on Friday')).toBeVisible()
  const event = page.waitForEvent('download')
  await panel.getByRole('link', { name: 'brief.txt' }).click()
  const file = await event
  expect(file.suggestedFilename()).toBe('brief.txt')
  const stream = await file.createReadStream()
  let text = ''
  for await (const chunk of stream) text += chunk.toString()
  expect(text).toBe('Send quote')
  await page.getByLabel('Workspace').selectOption('south')
  await page.getByRole('link', { name: /^Sam Lee(?: Solace)?$/ }).click()
  await expect(panel.getByRole('textbox')).toHaveCount(0)
  await expect(panel.getByText('Follow up on Friday')).toHaveCount(0)
})

test('compact detail, localization and invalid links', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/#/north/10001')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await page.getByRole('searchbox').fill('10000')
  await expect(page.getByRole('status')).toHaveText('1 contact')
  await page.getByRole('link', { name: /10000/ }).click()
  const contact = page.getByRole('complementary')
  await expect(contact.getByRole('heading', { level: 1 })).toContainText(
    '10000'
  )
  const draft = contact.getByRole('textbox')
  await draft.fill('Only for contact 10000')
  await page.setViewportSize({ width: 1366, height: 812 })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contacts')
  await expect(contact.getByRole('heading', { level: 2 })).toContainText(
    '10000'
  )
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(contact.getByRole('heading', { level: 1 })).toContainText(
    '10000'
  )
  await expect(draft).toHaveValue('Only for contact 10000')
  await page.getByRole('button', { name: 'ES', exact: true }).click()
  await expect(page.getByText('Guardar sin conexión')).toBeVisible()
  await expect(draft).toHaveValue('Only for contact 10000')
  await page.goto('/#/north/2')
  await expect(contact.getByRole('heading', { level: 1 })).toHaveText(
    'Leo Park'
  )
  await expect(draft).toHaveValue('')
  await page.getByRole('button', { name: /Volver/ }).click()
  await expect(page.getByRole('searchbox')).toBeVisible()
  expect(
    await page.evaluate(
      () =>
        (document.querySelector('.crm')?.scrollWidth ?? Infinity) <= innerWidth
    )
  ).toBe(true)
})
