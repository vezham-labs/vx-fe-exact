import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'

import { home, products } from './previews.mjs'
import { changes, describe, heartbeatMs } from './sync.mjs'
import { showInvitation, toolEnvironment } from './worker.mjs'

export const workerCommand = (alias, env = process.env) => {
  if (alias) {
    assert(
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(alias),
      'Use a trusted SSH host alias'
    )
    return {
      cmd: 'ssh',
      args: [
        '-T',
        '-o',
        'BatchMode=yes',
        '-o',
        'StrictHostKeyChecking=yes',
        '-o',
        'ForwardAgent=no',
        '-o',
        'ForwardX11=no',
        '-o',
        'ClearAllForwardings=yes',
        '-o',
        'ConnectTimeout=10',
        '-o',
        'ServerAliveInterval=15',
        '-o',
        'ServerAliveCountMax=3',
        alias,
        'vx-native-worker'
      ],
      env: { ...toolEnvironment(env), SSH_AUTH_SOCK: env.SSH_AUTH_SOCK }
    }
  }
  const local = toolEnvironment(env)
  for (const key of [
    'VX_PREVIEW_ADDRESS',
    'VX_PREVIEW_CLIENT',
    'VX_PREVIEW_TLS_KEY',
    'VX_PREVIEW_TLS_CERT',
    'EXACT',
    'BUN'
  ])
    if (env[key]) local[key] = env[key]
  return {
    cmd: process.execPath,
    args: [join(home, 'tools/workspace.mjs'), '--local'],
    env: local
  }
}

const connectWorker = async ({
  project,
  source,
  description,
  command,
  invite,
  log,
  signal,
  interval,
  launch
}) => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'vx-go-cli-'))
  const child = launch(command.cmd, command.args, {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: command.env
  })
  const output = createInterface({ input: child.stdout })
  let revision = 0,
    acknowledged = false,
    configChanged = false,
    waiting = true,
    previous,
    stopped = false,
    unavailable = false
  const send = value => child.stdin.write(JSON.stringify(value) + '\n')
  let retire
  const clearInvitation = () => {
    if (typeof retire === 'function') retire()
    retire = undefined
  }
  const finish = () => {
    if (stopped) return
    stopped = true
    clearInvitation()
    child.stdin.end()
  }
  const closed = new Promise(resolve => {
    child.once('error', () => resolve(1))
    child.once('close', code => resolve(code))
  })
  child.stdin.on('error', finish)
  signal?.addEventListener('abort', finish, { once: true })
  const sync = () => {
    if (waiting || stopped) return
    try {
      const actual = describe(project, source)
      if (!isDeepStrictEqual(description, actual)) {
        configChanged = true
        log(
          'Native configuration changed. Rebuild the matching client and restart this target.'
        )
        finish()
        return
      }
      const delta = changes(project, source, previous)
      unavailable = false
      if (!delta) return
      previous = delta.digests
      waiting = true
      send({ ...delta, revision: ++revision })
      log('Sync', project, revision, Object.keys(delta.files).join(', '))
    } catch {
      if (!unavailable)
        log(
          'Preview source missing or invalid. Restore the declared files to resume.'
        )
      unavailable = true
    }
  }
  const heartbeat = setInterval(() => {
    if (!stopped && child.stdin.writable && !child.stdin.writableNeedDrain)
      send({ type: 'heartbeat' })
  }, heartbeatMs)
  const timer = setInterval(sync, interval)
  try {
    if (signal?.aborted) finish()
    else send(description)
    for await (const line of output) {
      if (stopped) continue
      assert(line.length < 32768, 'Worker response exceeds the size limit')
      const packet = JSON.parse(line)
      switch (packet.type) {
        case 'ready':
          assert(waiting)
          assert.equal(packet.project, project)
          assert.equal(revision, 0)
          waiting = false
          sync()
          break
        case 'ack':
          assert(waiting && revision > 0)
          assert.equal(packet.revision, revision)
          acknowledged = true
          waiting = false
          sync()
          break
        case 'invite':
          assert.equal(packet.invite.project, project)
          clearInvitation()
          retire = invite(packet.invite, dir)
          break
        case 'log':
          if (
            packet.event === 'paired' ||
            packet.event === 'expired' ||
            packet.event === 'closed'
          )
            clearInvitation()
          log(packet.event, ...packet.details)
          break
        default:
          throw new Error('Unexpected worker response')
      }
    }
    const exit = await closed
    if (signal?.aborted || configChanged) return false
    assert(
      acknowledged && (exit === 0 || exit === 255 || exit === null),
      'Preview worker unavailable. Check authorization, client configuration and worker prerequisites.'
    )
    return true
  } finally {
    clearInterval(timer)
    clearInterval(heartbeat)
    signal?.removeEventListener('abort', finish)
    if (!stopped) finish()
    output.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

export const runPreview = async ({
  project,
  source = products[project],
  alias,
  invite = showInvitation,
  log = console.log,
  signal,
  interval = 500,
  launch = spawn
}) => {
  if (signal?.aborted) return
  const description = describe(project, source)
  const command = workerCommand(alias)
  for (let attempt = 0; !signal?.aborted; attempt++) {
    const retry = await connectWorker({
      project,
      source,
      description,
      command,
      invite,
      log,
      signal,
      interval,
      launch
    })
    if (!retry || signal?.aborted) return
    assert(
      attempt < 3,
      'Preview worker disconnected repeatedly. Restart the target to pair again.'
    )
    log(
      'Reconnecting worker',
      project,
      attempt + 1,
      'Pair again with the new invitation.'
    )
    try {
      await delay(500 * 2 ** attempt, undefined, { signal })
    } catch (error) {
      if (signal?.aborted) return
      throw error
    }
  }
}
