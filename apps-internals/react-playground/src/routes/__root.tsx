import { Outlet, createRootRoute } from '@tanstack/react-router'

import { AppFrame } from '@vezham/react'
import { createRootComponent } from '@vezham/start/tanstack'

import { tanstackHead, vxI18n } from '@generated/vx'

export const Route = createRootRoute({
  head: () => tanstackHead,
  component: createRootComponent({
    lang: vxI18n.defaultLanguage,
    children: (
      <AppFrame hasBottomNavigation={false} contentClassName="pt-0 pg-frame">
        <Outlet />
      </AppFrame>
    )
  })
})
