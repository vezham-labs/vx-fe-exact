// vx-bot/NOTE: The worker compiles the suite so the test Mac only needs Node and Xcode.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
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
    // vx-bot/NOTE: Match Exact's input order. Reveal a row action and let the host apply each input before reading the next frame.
    const input = async request => {
      await ask({ op: 'reveal', id })
      const result = await ask({ id, ...request })
      assert(
        result.delivery !== 'unsupported' && !result.refused,
        where + ' input refused'
      )
      const landed = await ask({ op: 'clock', land: true })
      assert(landed.settled !== false, where + ' input did not settle')
      return result
    }
    if (op === 'expect-text') {
      assert.equal(props.text ?? props.value, value, where + ' ' + target)
      assertions++
    } else if (op === 'type' && step.append === false) {
      await input({ op: 'type', text: step.text })
    } else if (op === 'key' && step.key === 'Enter') {
      await input({ op: 'type', key: 'Enter' })
    } else if (op === 'tap' && step.form === 'press') {
      const reply = await input({ op: 'tap' })
      assert(!reply.nativeView, where + ' requires native touch delivery')
    } else throw new Error('Unsupported portable check at ' + where)
  }
  assert(assertions > 0)
  return { test: test.name, steps: test.steps.length, assertions }
}

// vx-bot/NOTE: A reload closes the previous agent. Only the isolated test store survives the next launch.
export const acrossLaunches = async (suite, launch) => {
  assert.deepEqual(suite.properties, [])
  assert.equal(suite.tests.length, 1)
  const [test] = suite.tests
  assert.deepEqual(Object.keys(test).sort(), ['name', 'steps'])
  const groups = [[]]
  for (const step of test.steps) {
    if (step.op === 'reload') {
      assert.deepEqual(
        Object.keys(step).sort(),
        ['line', 'op'],
        'Unsupported reload options'
      )
      groups.push([])
    } else groups.at(-1).push(step)
  }
  assert(
    groups.every(steps => steps.some(step => step.op.startsWith('expect-'))),
    'Every launch needs an assertion'
  )
  let assertions = 0
  for (const [index, steps] of groups.entries()) {
    const result = await launch(
      { tests: [{ name: test.name, steps }], properties: [] },
      index
    )
    assert.equal(result.test, test.name)
    assert.equal(result.steps, steps.length)
    assert.equal(
      result.assertions,
      steps.filter(step => step.op.startsWith('expect-')).length
    )
    assertions += result.assertions
  }
  return {
    test: test.name,
    steps: test.steps.length,
    assertions,
    launches: groups.length
  }
}
export const launchEnvironment = (index, storage) => {
  assert(Number.isSafeInteger(index) && index >= 0)
  assert.match(storage, /^[a-z0-9-]+$/)
  return {
    EXACT_AGENT: '1',
    EXACT_AGENT_STORAGE: storage,
    EXACT_AGENT_SEED: String(index + 1),
    ...(index === 0 ? { EXACT_AGENT_STORAGE_FRESH: '1' } : {}),
    EXACT_FEEDBACK: '0'
  }
}

export const drive = async (suite, input, output, expectedPid) => {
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
  const hello = await ask()
  assert(hello.ready, 'Missing Exact agent greeting')
  if (expectedPid !== undefined)
    assert.equal(hello.pid, expectedPid, 'Connected to a different process')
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
  if (meta.project === 'notes-native')
    assert(
      process.env.EXACT_SIM,
      'Set EXACT_SIM to the dedicated Notes simulator'
    )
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
  const storage = 'suite-' + randomUUID()
  const pids = []
  try {
    const results = await acrossLaunches(
      json(join(root, 'suite.json')),
      async (part, index) => {
        const path = join(scratch, 'agent-' + index + '.sock')
        const env = Object.fromEntries(
          Object.entries(process.env).filter(
            ([key]) => !key.startsWith('SIMCTL_CHILD_')
          )
        )
        for (const [key, value] of Object.entries({
          ...launchEnvironment(index, storage),
          EXACT_AGENT_SOCKET: path
        }))
          env['SIMCTL_CHILD_' + key] = value
        const out = run(
          'xcrun',
          [
            'simctl',
            'launch',
            '--terminate-running-process',
            udid,
            meta.bundle
          ],
          { env }
        )
        const pid = Number(out.trim().match(/:\s*(\d+)$/)?.[1])
        assert(
          Number.isSafeInteger(pid) && pid > 0 && !pids.includes(pid),
          'Expected a new simulator process'
        )
        pids.push(pid)
        const socket = await socketAt(path)
        socket.setTimeout(60000, () =>
          socket.destroy(new Error('Exact agent timed out'))
        )
        try {
          return await drive(part, socket, socket, pid)
        } finally {
          socket.end()
        }
      }
    )
    const report = {
      ...meta,
      pids,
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
    rmSync(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await verify(process.argv[2] || fileURLToPath(new URL('.', import.meta.url)))
}
