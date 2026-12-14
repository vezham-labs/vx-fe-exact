import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { home } from './previews.mjs'
import { watchWorkspace, workspace } from './sync.mjs'
import { clientFor, startWorker } from './worker.mjs'

const send = packet => process.stdout.write(JSON.stringify(packet) + '\n')
const serve = async () => {
  assert(
    !process.stdout.isTTY && !process.stdin.isTTY,
    'Start the worker through the Nx preview target'
  )
  const local = process.argv[2] === '--local'
  const allowed = process.env.VX_PREVIEW_PROJECT
  const client = clientFor(
    process.env.VX_PREVIEW_CLIENT ||
      join(
        home,
        'dist/macos/NativeGo.app/Contents/Resources/PreviewClient.json'
      )
  )
  if (local)
    assert(
      !allowed && !process.env.SSH_CONNECTION,
      'Local protocol requires the local CLI'
    )
  else
    assert(
      allowed && client.httpsHost,
      'An SSH worker requires an authorized project and a private HTTPS client'
    )
  const input = createInterface({ input: process.stdin })
  let worker, mirror, project, closing
  const stop = () => {
    if (closing) return
    closing = worker?.close() ?? Promise.resolve()
    input.close()
    process.stdin.destroy()
  }
  const release = watchWorkspace(input, stop)
  process.stdout.on('error', stop)
  process.stdin.once('end', stop)
  for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM'])
    process.once(signal, stop)
  try {
    for await (const line of input) {
      if (closing) break
      assert(line.length < 3 * 1024 * 1024, 'Preview packet too large')
      const packet = JSON.parse(line)
      if (!mirror) {
        project = packet.project
        if (!local) assert.equal(project, allowed, 'Unauthorized project')
        mirror = workspace(packet)
        send({ type: 'ready', project })
        continue
      }
      if (packet.type === 'heartbeat') {
        assert.deepEqual(packet, { type: 'heartbeat' })
        continue
      }
      mirror.apply(packet)
      if (!worker) {
        worker = await startWorker({
          project,
          client,
          source: mirror.source,
          interval: 0,
          onInvite: invite => send({ type: 'invite', invite }),
          log: (event, ...details) => send({ type: 'log', event, details })
        })
      }
      if (closing) break
      await worker.update()
      if (closing) break
      send({ type: 'ack', revision: packet.revision })
    }
  } finally {
    release()
    input.close()
    try {
      await closing
      await worker?.close()
    } finally {
      mirror?.close()
    }
  }
}
try {
  await serve()
} catch (error) {
  console.error(
    'Preview worker refused the session.',
    error.code === 'ENOENT'
      ? 'Check the installed client and pinned Exact checkout.'
      : 'Check project authorization, configuration and worker prerequisites.'
  )
  process.exitCode = 1
  process.stdin.destroy()
}
