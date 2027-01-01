import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import Playground from '../src/pages/home'

describe('React Playground', () => {
  it('keeps a draft through language and section changes', () => {
    render(<Playground />)
    const title = screen.getByLabelText('Task name')
    fireEvent.change(title, { target: { value: 'Team   review' } })
    fireEvent.click(screen.getByText('Save task'))
    expect(screen.getByTestId('saved')).toHaveTextContent('Team review')
    fireEvent.click(screen.getByRole('tab', { name: 'People' }))
    fireEvent.click(screen.getByText('தமிழ்'))
    fireEvent.click(screen.getByText('படிவம்'))
    expect(title).toHaveValue('Team   review')
    fireEvent.click(screen.getByText('மீட்டமை'))
    expect(title).toHaveValue('')
    expect(screen.getByTestId('save')).toBeDisabled()
  })
})
