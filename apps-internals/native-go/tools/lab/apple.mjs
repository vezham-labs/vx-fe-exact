import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { checkCapacity, duo } from './jobs.mjs'
import { forward, ops } from './link.mjs'
import { probe } from './probe.mjs'
import { stageTicket } from './ticket.mjs'

export const proxy = async ({ post }, port) => {
  const server = createServer(async (req, res) => {
    try {
      assert(
        req.method === 'POST' &&
          ops.includes(req.url) &&
          !req.headers.origin &&
          !req.headers['transfer-encoding']
      )
      assert.equal(req.headers.host, '127.0.0.1:' + port)
      assert(Number(req.headers['content-length'] ?? 0) === 0)
      const response = await post(req.url, undefined, forward(req.headers))
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/json')
      if (response.signature) res.setHeader('vx-signature', response.signature)
      res.writeHead(response.status)
      res.end(response.payload)
    } catch {
      res.writeHead(403)
      res.end()
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return () => {
    server.close()
    server.closeAllConnections()
  }
}

export const showSimulator = ({ cli, mode, udid, automatic }) => {
  if (mode === 'verify' && automatic) return
  try {
    cli('open', '-a', 'Simulator', '--args', '-CurrentDeviceUDID', udid)
  } catch {
    // vx-bot/NOTE: Xcode 27 opens a specific simulator through Device Hub.
    cli('open', 'devices://device/open?id=' + encodeURIComponent(udid))
  }
}

const profiles = {
  iphone: {
    model: 'iPhone 17 Pro',
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  },
  ipad: {
    model: 'iPad Pro 11-inch (M5)',
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  },
  duo
}

export const selectAppleDevice = (
  family,
  list,
  { shared = false, pin } = {}
) => {
  assert(Object.hasOwn(profiles, family), 'Unknown Apple simulator target')
  const { model, runtime, deviceType } = profiles[family]
  const dedicated = family === 'duo' && (shared || pin !== undefined)
  if (dedicated)
    assert.match(
      pin ?? '',
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
      'Set VX_LAB_DUO_UDID on the mini for its dedicated Vezham Native Go Duo'
    )
  const name = dedicated ? 'Vezham Native Go Duo' : model
  const matches = list.filter(
    x =>
      x.isAvailable &&
      x.name === name &&
      (!dedicated || x.udid === pin) &&
      x.r === runtime &&
      (!deviceType || x.deviceTypeIdentifier === deviceType)
  )
  assert.equal(
    matches.length,
    1,
    'Expected one available ' + name + ' on ' + runtime
  )
  return matches[0]
}

export const apple = async ({
  shared = false,
  build,
  mode,
  bridge,
  signal,
  hash,
  cli,
  bundle
}) => {
  const { family, digest } = build
  const sim = (...args) => cli('xcrun', 'simctl', ...args)
  const devices = () =>
    Object.entries(
      JSON.parse(sim('list', 'devices', 'available', '--json')).devices
    ).flatMap(([r, items]) => items.map(x => ({ ...x, r })))
  const list = devices()
  const {
    udid,
    name: simulatorName,
    r: runtime,
    deviceTypeIdentifier: deviceType
  } = selectAppleDevice(family, list, {
    shared,
    pin: process.env.VX_LAB_DUO_UDID
  })
  const { model } = profiles[family]
  checkCapacity(list, udid, shared, () => cli('memory_pressure', '-Q'))
  let owned = false
  const scratch = mkdtempSync('/tmp/vx-live-')
  const socket = join(scratch, 'agent.sock')
  let stream, stopProxy, result, code, ticket
  const clearCode = () => {
    if (code && sim('pbpaste', udid) === code) {
      execFileSync('xcrun', ['simctl', 'pbcopy', udid], { input: ' ' })
    }
    code = undefined
  }
  try {
    console.log('Starting', simulatorName)
    sim('boot', udid)
    owned = true
    sim('bootstatus', udid)
    signal?.throwIfAborted()
    const app = sim('get_app_container', udid, bundle, 'app')
    cli('codesign', '--verify', '--strict', app)
    const check = () => assert.equal(hash(join(app, 'NativeGo')), digest)
    check()
    const client = JSON.parse(
      readFileSync(join(app, 'PreviewClient.json'), 'utf8')
    )
    assert.equal(client.bundle, bundle)
    assert.equal(client.target, 'aarch64-apple-ios-sim')
    assert(!client.httpsHost)
    showSimulator({ cli, mode, udid, automatic: Boolean(build.id) })
    if (build.id) {
      assert.equal(
        client.labTicket,
        1,
        'Use a simulator build with automatic pairing enabled'
      )
      const invite = await bridge.control('/begin', { build, mode, client })
      stopProxy = await proxy(bridge, invite.port)
      ticket = stageTicket(
        sim('get_app_container', udid, bundle, 'data'),
        invite,
        build.project
      )
    }
    const launched = execFileSync('xcrun', ['simctl', 'launch', udid, bundle], {
      encoding: 'utf8',
      env: {
        ...process.env,
        ...(ticket ? { SIMCTL_CHILD_VX_GO_TICKET: ticket.id } : {}),
        SIMCTL_CHILD_EXACT_AGENT: '1',
        SIMCTL_CHILD_EXACT_AGENT_TIMING:
          mode === 'verify' ? 'agent' : 'platform',
        SIMCTL_CHILD_EXACT_AGENT_SOCKET: socket,
        SIMCTL_CHILD_VX_GO_SELECTOR: join(scratch, 'select')
      }
    })
    const pid = Number(launched.trim().split(': ').at(-1))
    assert(pid > 0)
    for (let i = 0; i < 240; i++) {
      signal?.throwIfAborted()
      stream = connect(socket)
      try {
        await once(stream, 'connect')
        break
      } catch (e) {
        stream.destroy()
        if (!['ENOENT', 'ECONNREFUSED'].includes(e.code) || i === 239) throw e
        await delay(250)
      }
    }
    const linked = async () => {
      if (ticket) return
      const invite = await bridge.control('/begin', { build, mode, client })
      assert.equal(invite.project, 'todos')
      stopProxy = await proxy(bridge, invite.port)
      assert.equal(
        invite.invitation,
        'vxnativego://pair/todos?port=' + invite.port + '&id=' + invite.id
      )
      code = invite.code
      execFileSync('xcrun', ['simctl', 'pbcopy', udid], { input: code })
      sim('openurl', udid, invite.invitation)
      console.log(
        model,
        'Paste from the simulator pasteboard and tap Pair within two minutes.'
      )
    }
    const outcome = await probe({
      stream,
      build,
      linked,
      control: bridge.control,
      pid,
      android: false,
      withFolds:
        family === 'duo' &&
        mode === 'verify' &&
        ['todos', 'reminders', 'notes'].includes(build.project)
          ? async ({ ask, sample }) => {
              const { hinge, verifyFolds } = await import('./duo.mjs')
              const fold = hinge({ cli, sim, hash, scratch, udid })
              return verifyFolds({
                fold,
                ask,
                sample,
                check: () => signal?.throwIfAborted()
              })
            }
          : undefined,
      withLargeText:
        family === 'ipad' && process.env.VX_LAB_TEXT_SIZE === '1'
          ? task =>
              checkTextSize(
                size =>
                  sim('ui', udid, 'content_size', ...(size ? [size] : [])),
                task
              )
          : undefined,
      check: () => signal?.throwIfAborted(),
      signal,
      verify: mode === 'verify'
    })
    check()
    assert.equal(
      hash(join(sim('get_app_container', udid, bundle, 'app'), 'NativeGo')),
      digest
    )
    result = { ...outcome, model, simulatorName, runtime, deviceType }
  } finally {
    ticket?.clear()
    stream?.destroy()
    stopProxy?.()
    try {
      clearCode()
    } finally {
      rmSync(scratch, { recursive: true, force: true })
      if (owned && devices().find(x => x.udid === udid)?.state === 'Booted')
        sim('shutdown', udid)
    }
  }
  assert.equal(devices().find(x => x.udid === udid)?.state, 'Shutdown')
  return result
}

export const checkTextSize = async (size, task) => {
  const previous = size()
  assert.match(
    previous,
    /^(?:accessibility-)?(?:extra-small|small|medium|(?:extra-){0,3}large)$/
  )
  try {
    size('accessibility-large')
    await task()
  } finally {
    size(previous)
    assert.equal(size(), previous, 'Failed to restore simulator text size')
  }
}
