import { act, fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import Playground from '../src/pages/home'

describe('React Playground', () => {
  it('keeps the server-rendered form read-only until React can accept edits', () => {
    const page = new DOMParser().parseFromString(
      renderToString(<Playground />),
      'text/html'
    )
    for (const selector of [
      '[data-testid="title"]',
      '[data-testid="due"]',
      '[type="checkbox"]'
    ]) {
      expect(page.querySelector(selector)?.hasAttribute('disabled')).toBe(true)
    }
  })

  it('keeps a draft through language and section changes', async () => {
    // vx-bot/NOTE: jsdom lacks the Web Animations API used by the shared tab indicator.
    Element.prototype.getAnimations ??= () => []
    render(<Playground />)
    const title = screen.getByLabelText('Task name')
    expect(title).toBeEnabled()
    fireEvent.change(title, { target: { value: 'Team   review' } })
    fireEvent.click(screen.getByText('Save task'))
    expect(screen.getByTestId('saved')).toHaveTextContent('Team review')
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'People' }))
    })
    fireEvent.click(screen.getByText('தமிழ்'))
    await act(async () => {
      fireEvent.click(screen.getByText('படிவம்'))
    })
    expect(title).toHaveValue('Team   review')
    fireEvent.click(screen.getByText('மீட்டமை'))
    expect(title).toHaveValue('')
    expect(screen.getByTestId('save')).toBeDisabled()
  })
})
