import { expect, test } from '@vezham/config/playwright/test'

test('updates the shared count', async ({ page }) => {
  await page.goto('/')
  const add = page.getByRole('button', { name: 'Add one' })
  await add.click()
  await add.click()
  await expect(page.getByRole('status')).toHaveText('Count: 2')
})
