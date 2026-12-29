import { createFileRoute } from '@tanstack/react-router'

import { registerHome } from '@vx/web-shell/client'

import Page from '@pages/home'

export const Route = createFileRoute('/')({
  onEnter: import.meta.env.PROD ? registerHome : undefined,
  component: Page
})
