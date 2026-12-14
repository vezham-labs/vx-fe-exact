import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'

import { runPreview } from './preview-cli.mjs'
import { products } from './previews.mjs'

const project = Object.keys(products).find(
  key => realpathSync(products[key]) === realpathSync(process.cwd())
)
assert(project, 'Run the dev target from a supported Nx project')
const stop = new AbortController()
for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM'])
  process.once(signal, () => stop.abort())
await runPreview({
  project,
  signal: stop.signal,
  alias: process.env.VX_PREVIEW_WORKER
})
