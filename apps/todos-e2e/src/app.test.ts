import { expect, test } from '@vezham/config/playwright/test'

test.describe('todos', () => {
  test('adds, checks, reopens and deletes tasks', async ({ page }) => {
    await page.goto('/')
    const field = page.getByRole('textbox', { name: 'New todo' })
    const add = page.getByRole('button', { name: 'Add', exact: true })
    const count = page.getByRole('status')
    const first = page.getByRole('checkbox', { name: 'Buy milk', exact: true })

    await expect(count).toHaveText('0 items left')
    await field.fill('   ')
    await expect(add).toBeDisabled()
    await field.press('Enter')
    await expect(page.getByRole('checkbox')).toHaveCount(0)

    await field.fill('  Buy milk  ')
    await add.click()
    await expect(field).toHaveValue('')
    await expect(first).not.toBeChecked()
    await expect(count).toHaveText('1 item left')
    await field.fill('Walk the dog')
    await field.press('Enter')
    await expect(count).toHaveText('2 items left')

    await first.press('Space')
    await expect(first).toBeChecked()
    await expect(count).toHaveText('1 item left')
    await page.getByText('Buy milk', { exact: true }).click()
    await expect(first).not.toBeChecked()
    await expect(count).toHaveText('2 items left')

    await page.getByRole('button', { name: 'Delete Buy milk' }).click()
    await expect(first).toHaveCount(0)
    await expect(count).toHaveText('1 item left')
    await page.getByRole('button', { name: 'Delete Walk the dog' }).click()
    await expect(count).toHaveText('0 items left')
    await expect(
      page.getByText('Your list is clear.', { exact: false })
    ).toBeVisible()
  })

  test('keeps keyboard focus on a nearby task after deletion', async ({
    page
  }) => {
    await page.goto('/')
    const field = page.getByRole('textbox', { name: 'New todo' })
    const remove = (name: string) =>
      page.getByRole('button', { name: 'Delete ' + name }).press('Enter')
    const next = page.getByRole('checkbox', { name: 'Second' })
    for (const name of ['First', 'Second', 'Third']) {
      await field.fill(name)
      await field.press('Enter')
    }
    await remove('First')
    await expect(next).toBeFocused()
    await remove('Third')
    await expect(next).toBeFocused()
    await remove('Second')
    await expect(field).toBeFocused()
  })

  test('keeps long tasks and delete controls inside a narrow screen', async ({
    page
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')
    const field = page.getByRole('textbox', { name: 'New todo' })
    await field.fill('Todo'.repeat(30))
    await expect(
      page.getByRole('button', { name: 'Add', exact: true })
    ).toBeEnabled()
    await field.press('Enter')
    const row = page.getByRole('listitem')
    await expect(row).toBeVisible()
    expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(
      true
    )
    await expect(page.getByRole('button', { name: /^Delete / })).toBeInViewport(
      { ratio: 1 }
    )
  })

  test('loads an unmatched route', async ({ page }) => {
    await page.goto('/hello-world')

    await expect(page.locator('[data-vx-not-found-path]')).toHaveText(
      ': /hello-world'
    )
  })
})
