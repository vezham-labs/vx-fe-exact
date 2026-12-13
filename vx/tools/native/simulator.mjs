// vx-bot/NOTE: The worker compiles the suite so the test Mac only needs Node and Xcode.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { basename, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, {
    encoding: 'utf8',
    timeout: 240000,
    ...options
  }).trim()
const json = path => JSON.parse(readFileSync(path, 'utf8'))

// vx-bot/NOTE: Reject unsupported operations so new coverage cannot pass silently.
export const replay = async (suite, ask) => {
  assert.equal(
    suite.tests.length,
    1,
    'Portable checks require one isolated test'
  )
  assert.deepEqual(suite.properties, [])
  const [test] = suite.tests
  assert.deepEqual(Object.keys(test).sort(), ['name', 'steps'])
  assert(test.steps.length > 0)
  const settle = async () => {
    const reply = await ask({ op: 'clock', data: true })
    assert.equal(reply.settled, true, 'Data did not settle')
  }
  await settle()
  let assertions = 0
  for (const step of test.steps) {
    const { op, target, line, value } = step
    const where = 'app.test.contract line ' + line + ' (' + op + ')'
    if (op === 'clock' && step.arg === 'data') {
      await settle()
      continue
    }
    if (op === 'expect-state' && step.comparison === 'equal') {
      const { resources, slots, derives } = await ask({ op: 'state' })
      const actual = step.name.split('.').reduce((obj, key) => obj?.[key], {
        ...resources,
        ...derives,
        ...slots
      })
      assert.deepEqual(actual, value, where + ' ' + step.name)
      assertions++
      continue
    }
    const { nodes } = await ask({ op: 'tree' })
    const node = nodes.find(n => !n.inactive && n.props.testId === target)
    if (op === 'expect-tree') {
      assert.equal(Boolean(node), step.present, where + ' ' + target)
      assertions++
      continue
    }
    assert(node, where + ' missing ' + target)
    const { id, props } = node
    if (op === 'expect-text') {
      assert.equal(props.text ?? props.value, value, where + ' ' + target)
      assertions++
    } else if (op === 'type' && step.append === false) {
      await ask({ op: 'type', id, text: step.text })
    } else if (op === 'key' && step.key === 'Enter') {
      await ask({ op: 'type', id, key: 'Enter' })
    } else if (op === 'tap' && step.form === 'press') {
      const reply = await ask({ op: 'tap', id })
      assert(!reply.nativeView, where + ' requires native touch delivery')
    } else throw new Error('Unsupported portable check at ' + where)
  }
  assert(assertions > 0)
  return { test: test.name, steps: test.steps.length, assertions }
}

export const drive = async (suite, input, output) => {
  const lines = createInterface({ input })[Symbol.asyncIterator]()
  const ask = async request => {
    if (request) output.write(JSON.stringify(request) + '\n')
    const { done, value } = await lines.next()
    assert(!done, 'Agent closed its connection')
    const result = JSON.parse(value)
    assert(
      !result.error && !result.pushed,
      result.error || 'App lost foreground'
    )
    return result
  }
  assert((await ask()).ready, 'Missing Exact agent greeting')
  return replay(suite, ask)
}

export const selectDevice = (devices, selector) => {
  const available = Object.entries(devices).flatMap(([runtime, list]) =>
    list
      .filter(
        d =>
          d.isAvailable &&
          runtime.includes('.iOS-') &&
          /iPhone|iPad/.test(d.deviceTypeIdentifier)
      )
      .map(d => ({ ...d, runtime }))
  )
  const matches = available.filter(d =>
    selector
      ? d.udid === selector || d.name === selector
      : d.state === 'Booted' && d.deviceTypeIdentifier.includes('iPhone')
  )
  assert.equal(
    matches.length,
    1,
    'Select one available simulator using EXACT_SIM=<UDID> from xcrun simctl list devices available'
  )
  return matches[0]
}

const socketAt = async path => {
  const end = Date.now() + 240000
  while (Date.now() < end) {
    const socket = connect(path)
    try {
      await once(socket, 'connect')
      return socket
    } catch (error) {
      socket.destroy()
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error
      await delay(300)
    }
  }
  throw new Error('Simulator app never opened its Exact agent socket')
}

export const fingerprint = directory =>
  createHash('sha256')
    .update(readFileSync(join(directory, 'Simulator.app', 'receipt.json')))
    .update(readFileSync(join(directory, 'suite.json')))
    .digest('hex')

export const verify = async directory => {
  const root = resolve(directory)
  const meta = json(join(root, 'build.json'))
  rmSync(join(root, 'passed.json'), { force: true })
  const bundle = join(root, 'Simulator.app')
  assert.equal(
    fingerprint(root),
    meta.fingerprint,
    'Simulator app or test changed'
  )
  const info = JSON.parse(
    run('plutil', ['-convert', 'json', '-o', '-', join(bundle, 'Info.plist')])
  )
  assert.equal(info.DTPlatformName, 'iphonesimulator')
  assert.equal(info.CFBundleIdentifier, meta.bundle)
  const binary = join(bundle, basename(info.CFBundleExecutable))
  const arch = run('uname', ['-m'])
  run('lipo', ['-verify_arch', arch, binary])
  run('codesign', ['--verify', '--deep', '--strict', bundle])
  const sim = (...args) => run('xcrun', ['simctl', ...args])
  const device = selectDevice(
    JSON.parse(sim('list', 'devices', 'available', '--json')).devices,
    process.env.EXACT_SIM
  )
  const { name, runtime, udid } = device
  console.log(meta.project, meta.commit, name, runtime, arch)
  sim('bootstatus', udid, '-b')
  sim('install', udid, bundle)
  const scratch = mkdtempSync('/tmp/vx-ios-')
  const path = join(scratch, 'agent.sock')
  let socket
  try {
    run(
      'xcrun',
      ['simctl', 'launch', '--terminate-running-process', udid, meta.bundle],
      {
        env: {
          ...process.env,
          SIMCTL_CHILD_EXACT_AGENT: '1',
          SIMCTL_CHILD_EXACT_AGENT_SOCKET: path
        }
      }
    )
    socket = await socketAt(path)
    socket.setTimeout(60000, () =>
      socket.destroy(new Error('Exact agent timed out'))
    )
    const results = await drive(json(join(root, 'suite.json')), socket, socket)
    const report = {
      ...meta,
      deviceType: device.deviceTypeIdentifier,
      runtime,
      arch,
      ...results,
      passedAt: new Date().toISOString()
    }
    writeFileSync(
      join(root, 'passed.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    console.log('PASS', report)
  } finally {
    socket?.end()
    rmSync(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await verify(process.argv[2] || fileURLToPath(new URL('.', import.meta.url)))
}
