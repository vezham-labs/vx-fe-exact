import { join } from 'node:path'

import { defineConfig } from '@vezham/config/playwright'

export default defineConfig(__filename, {
  webServer: {
    // vx-bot/NOTE: Nx builds the product first. Let Playwright own Vite so teardown closes the port.
    cwd: join(__dirname, '../notes'),
    command:
      'node --env-file=.env ../../node_modules/vite/bin/vite.js preview --host localhost --strictPort'
  }
})
