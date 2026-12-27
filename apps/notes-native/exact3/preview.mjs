import { createElement } from 'react'
import { createRoot } from 'react-dom/client'

import { MarkdownPreview } from '@vx/react/markdown'

class Preview {
  constructor({ element, props }) {
    element.style.overflow = 'auto'
    element.style.overflowWrap = 'anywhere'
    this.view = createRoot(element)
    this.setProps(props)
  }
  setProps({ content }) {
    this.view.render(createElement(MarkdownPreview, { body: content }))
  }
  destroy() {
    this.view.unmount()
  }
}
export const roster = { 'note-preview': { view: Preview } }
