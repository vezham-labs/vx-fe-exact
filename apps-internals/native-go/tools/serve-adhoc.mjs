import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { endpoint, installer, readRelease } from './install.mjs'

assert(
  !process.env.CI && !process.env.GITHUB_ACTIONS,
  'Serve only from a private host'
)
process.umask(0o077)
const release = readRelease(process.env.VX_SIGNED_OUTPUT)
const config = endpoint(process.env)
const { server, expires, run, invitation } = installer(config, release)
server.listen(config.port, config.address)
await once(server, 'listening')
const privateDir = mkdtempSync(join(tmpdir(), 'vx-native-install-'))
const path = join(privateDir, 'invite.txt')
process.once('exit', () => rmSync(privateDir, { recursive: true, force: true }))
const stop = () => {
  clearTimeout(timer)
  server.close()
  server.closeAllConnections()
}
const timer = setTimeout(stop, expires - Date.now())
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
writeFileSync(path, invitation, { flag: 'wx', mode: 0o600 })
console.log('Private invitation file:', path)
if (run) console.log('For the switch report use VX_SWITCH_RUN=' + run)
console.log(
  'Expires at',
  new Date(expires).toISOString(),
  'or when this process stops.'
)
