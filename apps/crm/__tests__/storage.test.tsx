import { render, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { vi } from 'vitest'

import { change } from '@vx/crm'

import Home from '../src/pages/home'

const key = 'vx.crm.pilot.1'

describe('Directory startup', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
    sessionStorage.removeItem(key)
  })

  it('leaves storage untouched during render and restores the selected contact after mount', async () => {
    window.history.replaceState(null, '', '/#/north/1')
    const saved = change('', 'north', 1, 'edit', 'Saved before refresh')
    sessionStorage.setItem(key, saved.snapshot)
    const reads = vi.spyOn(Storage.prototype, 'getItem')
    const html = renderToString(<Home />)
    expect(reads).not.toHaveBeenCalledWith(key)
    expect(html).not.toContain('Saved before refresh')
    const page = render(<Home />)
    expect(await page.findByText('Saved before refresh')).toBeVisible()
    expect(reads).toHaveBeenCalledWith(key)
    expect(sessionStorage.getItem(key)).toBe(saved.snapshot)
  })

  it('still opens the editor with a warning when storage is unavailable', async () => {
    window.history.replaceState(null, '', '/#/north/1')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage disabled', 'SecurityError')
    })
    const page = render(<Home />)
    expect(await page.findByRole('alert')).toHaveTextContent(
      'Changes last until reload'
    )
    await waitFor(() => expect(page.getByRole('textbox')).toBeEnabled())
  })
})
