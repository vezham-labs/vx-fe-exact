import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

import { defineConfig } from '@vezham/config/playwright'

// vx-bot/NOTE: In-process Nx plugins can inherit a sibling's PRE_PORT.
const cwd = join(__dirname, '../react-playground')
const port = Number(parseEnv(readFileSync(join(cwd, '.env'), 'utf8')).PRE_PORT)
const baseURL = process.env.BASE_URL || `http://localhost:${port}`

export default defineConfig(__filename, {
  use: { baseURL },
  webServer: {
    // vx-bot/NOTE: Nx builds the product first. Let Playwright own Vite so teardown closes the port.
    cwd,
    env: { NODE_ENV: 'production', V_IS_DEBUG: 'false' },
    url: baseURL,
    command: `node --env-file=.env ../../node_modules/vite/bin/vite.js preview --host localhost --strictPort --port ${port}`
  }
})
