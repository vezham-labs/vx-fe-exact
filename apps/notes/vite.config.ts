import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

import { defineConfig, getPrerenderPages } from '@vezham/config/presets/app'

import { homeShell } from '@vx/web-shell'

export default defineConfig({
  root: import.meta.dirname,
  // vx-bot/NOTE: Keep Nitro away from stale compiler output in dist.
  build: { outDir: '.nitro/vite/public' },
  plugins: [
    nitro({
      hooks: { compiled: homeShell('notes') },
      rollupConfig: { external: [/^@sentry\//] }
    }),
    tanstackStart({
      // vx-bot/NOTE: React Start supplies its own registration. Only the standalone route CLI needs the configured footer.
      router: { routeTreeFileFooter: [] },
      spa: {
        enabled: true,
        prerender: {
          enabled: true,
          crawlLinks: true
        }
      },
      pages: getPrerenderPages(import.meta.dirname)
    }),
    tailwindcss(),
    react(),
    nxReadySignal()
  ]
})
