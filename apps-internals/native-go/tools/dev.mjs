import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'

import { home, products } from './previews.mjs'
import { clientFor, showInvitation, startWorker } from './worker.mjs'

const project = Object.keys(products).find(
  key => realpathSync(products[key]) === realpathSync(process.cwd())
)
assert(project, 'Run the dev target from a supported Nx project')
const client = clientFor(
  process.env.VX_PREVIEW_CLIENT ||
    join(home, 'dist/macos/NativeGo.app/Contents/Resources/PreviewClient.json')
)
const server = await startWorker({ project, client, onInvite: showInvitation })
const stop = async () => {
  await server.close()
  process.exitCode = 0
}
for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM']) process.once(signal, stop)
