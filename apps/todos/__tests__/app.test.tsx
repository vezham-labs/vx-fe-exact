import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { render, waitFor } from '@testing-library/react'

import { createRouter } from '@vezham/start/router/tanstack'

import { vxI18n } from '../src/generated/vx'
import { routeTree } from '../src/routeTree.gen'

const renderApp = async (path = '/') => {
  const router = createRouter({
    history: createMemoryHistory({
      initialEntries: [path]
    }),
    routeTree
  })

  await router.load()

  return render(<RouterProvider router={router} />, { container: document })
}

describe('App', () => {
  it('uses the configured default language for the document', async () => {
    await renderApp()

    await waitFor(() =>
      expect(document.documentElement.lang).toBe(vxI18n.defaultLanguage)
    )
  })

  it('opens a new list with an empty input and a disabled Add button', async () => {
    const page = await renderApp()

    expect(await page.findByRole('heading', { name: 'Todos' })).toBeVisible()
    expect(page.getByRole('textbox', { name: 'New todo' })).toHaveValue('')
    expect(page.getByRole('button', { name: 'Add' })).toBeDisabled()
    expect(page.getByRole('status')).toHaveTextContent('0 items left')
  })
})
