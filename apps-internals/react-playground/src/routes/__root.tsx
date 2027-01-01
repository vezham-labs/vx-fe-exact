import { Outlet, createRootRoute } from '@tanstack/react-router'
import { useEffect } from 'react'

import { AppFrame } from '@vezham/react'
import { useMediaQuery } from '@vezham/react-v3'
import { createRootComponent } from '@vezham/start/tanstack'

import { tanstackHead, vxI18n } from '@generated/vx'

const Root = createRootComponent({
  lang: vxI18n.defaultLanguage,
  children: (
    <AppFrame hasBottomNavigation={false} contentClassName="pt-0 pg-frame">
      <Outlet />
    </AppFrame>
  )
})

export const Route = createRootRoute({
  head: () => tanstackHead,
  component: function PlaygroundRoot() {
    const dark = useMediaQuery('(prefers-color-scheme: dark)', {
      initializeWithValue: false
    })
    useEffect(() => {
      const root = document.documentElement
      const previous = root.classList.contains('dark')
      root.classList.toggle('dark', dark)
      return () => {
        root.classList.toggle('dark', previous)
      }
    }, [dark])
    return <Root />
  }
})
