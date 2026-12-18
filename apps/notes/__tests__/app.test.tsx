import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { newNote } from '@vx/notes'

import { Editor, Paper } from '../src/pages/home/editor'

describe('Notes editor', () => {
  it('renders emphasis and keeps scripts, remote images and links out of the reading pane', () => {
    const { container } = render(
      <Paper
        body={
          '**Emphasis**\n\n![image](https://example.invalid/pixel) [title](https://example.invalid) <script>bad()</script>'
        }
      />
    )
    expect(container.querySelector('strong')?.textContent).toBe('Emphasis')
    expect(container.querySelector('a, img, script')).toBeNull()
  })
  it('keeps a stale draft and offers a new copy with no remote identity', () => {
    const save = vi.fn()
    const draft = { ...newNote('Work'), id: 7, version: 12, title: 'Itinerary' }
    render(
      <Editor
        initial={draft}
        folders={['Work']}
        busy={false}
        stale
        save={save}
        cancel={vi.fn()}
      />
    )
    fireEvent.change(screen.getByLabelText('Note body'), {
      target: { value: 'Pier 2' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy' }))
    expect(save).toHaveBeenCalledWith({
      ...draft,
      id: 0,
      version: 0,
      body: 'Pier 2'
    })
  })
})
