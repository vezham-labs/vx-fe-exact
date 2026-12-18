import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { IconAction } from '../src'

describe('IconAction', () => {
  it('labels an icon button and avoids submitting an enclosing form', () => {
    const output = renderToStaticMarkup(
      <IconAction label="Pin note" run={vi.fn()}>
        <span aria-hidden="true">P</span>
      </IconAction>
    )
    expect(output).toContain('aria-label="Pin note"')
    expect(output).toContain('type="button"')
  })
  it('exposes the disabled state', () => {
    const output = renderToStaticMarkup(
      <IconAction label="Save" disabled run={vi.fn()}>
        S
      </IconAction>
    )
    expect(output).toMatch(/(aria-disabled="true"| disabled=)/)
  })
})
