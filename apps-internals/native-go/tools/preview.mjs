import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'

import { isFamily } from './lab/jobs.mjs'
import { home, products } from './previews.mjs'
import { clientFor, startWorker, toolEnvironment } from './worker.mjs'

const [family] = process.argv.slice(2)
assert(family === 'macos' || isFamily(family))
const project = Object.keys(products).find(
  key => realpathSync(products[key]) === realpathSync(process.cwd())
)
assert(project, 'Run preview from a registered Native Go project')
console.log('Native Go preview', project, family)

const desktop = async () => {
  const app = join(home, 'dist/macos/NativeGo.app')
  execFileSync('codesign', ['--verify', '--strict', '--deep', app])
  const client = clientFor(join(app, 'Contents/Resources/PreviewClient.json'))
  assert(
    client.target === 'aarch64-apple-darwin' && !client.httpsHost,
    'Install a local macOS build first'
  )
  let invitation,
    child,
    interrupted = false
  const stop = () => {
    interrupted = true
    if (child && child.exitCode === null && !child.signalCode)
      child.kill('SIGTERM')
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.once(signal, stop)
  const check = process.env.VX_GO_CHECK === '1'
  let confirmed = false,
    timer
  const worker = await startWorker({
    onApplied: revision => {
      if (!confirmed) console.log('Live', project, revision)
      confirmed = true
      if (check) stop()
    },
    project,
    client,
    onInvite: value => {
      invitation = value
    },
    log: (event, ...fields) => {
      if (event === 'paired') {
        invitation = undefined
        console.log('Paired', project)
      } else console.log(event, ...fields)
    }
  })
  try {
    await worker.update()
    if (interrupted) return
    assert(
      invitation && invitation.expires > Date.now(),
      'Start preview again for a fresh invitation'
    )
    child = spawn(join(app, 'Contents/MacOS/NativeGo'), [], {
      env: {
        ...toolEnvironment(),
        VX_GO_PIPE: '1',
        ...(check ? { VX_GO_CHECK: '1' } : {})
      },
      stdio: ['ignore', 'ignore', 'inherit', 'pipe']
    })
    if (check) timer = setTimeout(stop, 30000)
    child.stdio[3].on('error', stop)
    child.stdio[3].end(invitation.code)
    invitation = undefined
    const [code, signal] = await once(child, 'close')
    if (check) assert(confirmed, 'The app did not acknowledge a live revision')
    if (!interrupted) assert(code === 0, 'Native Go exited ' + (signal ?? code))
  } finally {
    clearTimeout(timer)
    await worker.close()
  }
}

if (family === 'macos') await desktop()
else {
  process.env.VX_LAB_PROJECT = project
  process.env.VX_LAB_FAMILY = family
  process.env.VX_LAB_AUTOMATIC = '1'
  process.argv.length = 2
  await import('./lab/server.mjs')
}
