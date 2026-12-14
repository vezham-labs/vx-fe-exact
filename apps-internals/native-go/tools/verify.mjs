import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { replay, selectDevice } from './simulator.mjs'
import { checkSwitches, simulatorFamily } from './switches.mjs'

const dir = fileURLToPath(new URL('.', import.meta.url))
const read = name => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
const build = read('build')
const mac = build.platform === 'macos'
const app = join(dir, 'NativeGo.app')
const binary = join(app, mac ? 'Contents/MacOS/NativeGo' : 'NativeGo')
const digest = () =>
  createHash('sha256').update(readFileSync(binary)).digest('hex')
const report = join(dir, 'passed.json')
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', timeout: 240000, ...opts }).trim()
rmSync(report, { force: true })
assert.equal(build.bundle, 'app.vezham.native.go')
assert.equal(
  build.target,
  mac ? 'aarch64-apple-darwin' : 'aarch64-apple-ios-sim'
)
const plist = join(app, mac ? 'Contents/Info.plist' : 'Info.plist')
assert.equal(
  run('plutil', ['-extract', 'CFBundleIdentifier', 'raw', plist]),
  build.bundle
)
run('codesign', ['--verify', '--deep', '--strict', app])
const initial = digest()

const simulator = async scratch => {
  const sim = (...args) => run('xcrun', ['simctl', ...args])
  assert.match(
    process.env.EXACT_SIM ?? '',
    /^[0-9a-f-]{36}$/i,
    'Set EXACT_SIM to the dedicated simulator UDID'
  )
  const device = selectDevice(
    JSON.parse(sim('list', 'devices', 'available', '--json')).devices,
    process.env.EXACT_SIM
  )
  const family = simulatorFamily(
    device.deviceTypeIdentifier,
    process.env.VX_DEVICE_FAMILY
  )
  const socket = join(scratch, 'agent.sock')
  const selector = join(scratch, 'select')
  sim('bootstatus', device.udid, '-b')
  sim('install', device.udid, app)
  run(
    'xcrun',
    [
      'simctl',
      'launch',
      '--terminate-running-process',
      device.udid,
      build.bundle
    ],
    {
      env: {
        ...process.env,
        SIMCTL_CHILD_EXACT_AGENT: '1',
        SIMCTL_CHILD_EXACT_AGENT_SOCKET: socket,
        SIMCTL_CHILD_VX_GO_SELECTOR: selector
      }
    }
  )
  let seq = 0
  const select = index => {
    writeFileSync(selector + '.next', Buffer.from([++seq, index]))
    renameSync(selector + '.next', selector)
  }
  const end = Date.now() + 180000
  while (Date.now() < end) {
    const stream = connect(socket)
    try {
      await once(stream, 'connect')
      return {
        input: stream,
        output: stream,
        select,
        close: () => stream.end(),
        device: {
          family,
          runtime: device.runtime,
          deviceType: device.deviceTypeIdentifier
        }
      }
    } catch (error) {
      stream.destroy()
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error
      await delay(250)
    }
  }
  throw new Error('Timed out waiting for Native Go on the simulator')
}

const desktop = scratch => {
  const runID = randomUUID()
  const child = spawn(binary, [], {
    env: {
      ...process.env,
      EXACT_AGENT: '1',
      VX_GO_TEST: '1',
      VX_GO_SWITCH_RUN: runID,
      VX_GO_TRACE_DIR: scratch
    },
    stdio: ['pipe', 'pipe', 'inherit', 'pipe']
  })
  return {
    input: child.stdout,
    output: child.stdin,
    select: index => child.stdio[3].write(Buffer.from([index])),
    close: () => child.stdin.end(),
    runID,
    pid: child.pid
  }
}

const verify = async client => {
  const lines = createInterface({ input: client.input })[Symbol.asyncIterator]()
  const receive = async () => {
    let alarm
    try {
      const timeout = new Promise((_, reject) => {
        alarm = setTimeout(
          () => reject(new Error('No response from Native Go')),
          45000
        )
      })
      const { value, done } = await Promise.race([lines.next(), timeout])
      assert(!done, 'Native Go closed the agent connection')
      return JSON.parse(value)
    } finally {
      clearTimeout(alarm)
    }
  }
  const hello = await receive()
  assert.equal(hello.ready, true, hello.error)
  assert(hello.pid > 0)
  if (mac) assert.equal(hello.pid, client.pid)
  const ask = async request => {
    client.output.write(JSON.stringify(request) + '\n')
    const result = await receive()
    assert(
      !result.error && !result.pushed,
      result.error || 'Preview left foreground'
    )
    return result
  }
  const sequence = []
  const change = async (index, project) => {
    client.select(index)
    const status = await receive()
    assert.deepEqual(status, {
      pid: hello.pid,
      project,
      sequence: sequence.length + 1,
      sessions: 1
    })
    assert.equal(digest(), initial)
    sequence.push(project)
    console.log('Preview', status)
  }
  const visible = async id =>
    (await ask({ op: 'tree' })).nodes.some(
      node => !node.inactive && node.props.testId === id
    )
  await change(0, 'todos')
  const todos = await replay(read('todos'), ask)
  assert(await visible('title-3'))
  client.select(255)
  assert.equal((await receive()).error, 'Unknown preview')
  assert(await visible('title-3'), 'Rejected switch lost Todos')
  await change(1, 'inventory')
  const inventory = await replay(read('inventory'), ask)
  assert(!(await visible('new-todo')))
  await change(0, 'todos')
  assert((await ask({ op: 'clock', data: true })).settled)
  assert(await visible('empty'))
  assert(!(await visible('title-3')))
  assert(!(await visible('units')))
  assert.deepEqual((await ask({ op: 'state' })).resources.listData.items, [])
  const again = await replay(read('todos'), ask)
  assert.deepEqual(again, todos)
  assert.equal(digest(), initial)
  return {
    ...build,
    ...client.device,
    pid: hello.pid,
    sequence,
    binarySHA256: initial,
    todos,
    inventory,
    again,
    passedAt: new Date().toISOString()
  }
}

const scratch = mkdtempSync('/tmp/vx-go-')
let client
try {
  client = mac ? desktop(scratch) : await simulator(scratch)
  const result = await verify(client)
  if (mac)
    result.hostEvidence = checkSwitches(
      JSON.parse(readFileSync(join(scratch, 'native-go-switch.json'), 'utf8')),
      {
        run: client.runID,
        pid: client.pid,
        binarySHA256: initial,
        commit: build.commit,
        family: 'mac'
      }
    )
  writeFileSync(report, JSON.stringify(result, null, 2) + '\n')
  console.log('PASS', result)
} finally {
  client?.close()
  rmSync(scratch, { recursive: true, force: true })
}
