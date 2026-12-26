import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

import { selectAppleDevice } from '../../../apps-internals/native-go/tools/lab/apple.mjs'
import { hinge } from '../../../apps-internals/native-go/tools/lab/duo.mjs'
import {
  checkCapacity,
  checkProcessCapacity
} from '../../../apps-internals/native-go/tools/lab/jobs.mjs'

export const hash = path =>
  createHash('sha256').update(readFileSync(path)).digest('hex')
const run = (file, args, env = process.env) =>
  execFileSync(file, args, {
    env,
    encoding: 'utf8',
    timeout: 240000,
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim()
const cli = (file, ...args) => run(file, args)
const sim = (...args) => cli('xcrun', 'simctl', ...args)
const devices = () =>
  Object.entries(JSON.parse(sim('list', 'devices', '--json')).devices).flatMap(
    ([r, items]) => items.map(x => ({ ...x, r }))
  )
const shared = process.env.VX_LAB_SHARED === '1'
const capacity = target => {
  checkCapacity(devices(), target, shared, () => cli('memory_pressure', '-Q'))
  assert(
    !/^emulator-/m.test(cli('adb', 'devices')),
    'Another emulator is in use'
  )
}
const session = async ({ target, pid, shutdown, signal }) => {
  let stream
  const close = async () => {
    stream?.destroy()
    await shutdown()
  }
  try {
    for (let i = 0; ; i++) {
      signal.throwIfAborted()
      stream = connect(target)
      try {
        await once(stream, 'connect')
        break
      } catch (e) {
        stream.destroy()
        if (i >= 239 || !['ENOENT', 'ECONNREFUSED'].includes(e.code)) throw e
        await delay(250)
      }
    }
    stream.setTimeout(45000, () => stream.destroy(new Error('Agent timed out')))
    const reader = createInterface({ input: stream })
    reader.on('error', () => stream.destroy())
    const lines = reader[Symbol.asyncIterator]()
    const ask = async request => {
      signal.throwIfAborted()
      if (request) stream.write(JSON.stringify(request) + '\n')
      const { value, done } = await lines.next()
      assert(!done, 'Agent disconnected')
      const result = JSON.parse(value)
      assert(
        !result.error && !result.pushed,
        result.error || 'Unexpected view change'
      )
      return result
    }
    const hello = await ask()
    assert(hello.ready)
    if (typeof target === 'string') assert.equal(hello.pid, pid)
    const read = async () => {
      const clock = await ask({ op: 'clock', data: true })
      assert(clock.settled, 'Outstanding data operation')
      return (await ask({ op: 'state' })).resources.data
    }
    const tree = async () =>
      (await ask({ op: 'tree' })).nodes.filter(n => !n.inactive)
    const act = async (testId, event = { op: 'tap' }) => {
      const node = (await tree()).find(n => n.props.testId === testId)
      assert(node && !node.props.disabled, 'Missing or disabled ' + testId)
      await ask({ ...event, id: node.id })
      return read()
    }
    return { ask, read, act, tree, close, pid }
  } catch (e) {
    await close()
    throw e
  }
}

const apple = async ({ family, scratch, signal, execute }) => {
  const pin = process.env.VX_LAB_DUO_UDID
  if (family === 'duo') assert(pin, 'Pin a dedicated Duo')
  const {
    udid,
    name: model,
    r: runtime
  } = selectAppleDevice(family, devices(), { shared, pin })
  const state = () => devices().find(x => x.udid === udid)?.state
  capacity(udid)
  console.log('Starting', model, runtime)
  sim('boot', udid)
  try {
    sim('bootstatus', udid)
    assert.equal(state(), 'Booted')
    const fold =
      family === 'duo' ? hinge({ cli, sim, hash, scratch, udid }) : undefined
    await execute({
      model,
      runtime,
      fold,
      install: async ({ bundle, product }, archive) => {
        const dir = join(scratch, product)
        mkdirSync(dir)
        cli('ditto', '-x', '-k', archive, dir)
        const apps = readdirSync(dir).filter(x => x.endsWith('.app'))
        assert.equal(apps.length, 1)
        const app = join(dir, apps[0])
        const plist = (base, key) =>
          cli(
            '/usr/libexec/PlistBuddy',
            '-c',
            'Print :' + key,
            join(base, 'Info.plist')
          )
        assert.equal(plist(app, 'CFBundleIdentifier'), bundle)
        assert.equal(plist(app, 'DTPlatformName'), 'iphonesimulator')
        const exe = plist(app, 'CFBundleExecutable')
        assert(!exe.includes('/'))
        const digest = hash(join(app, exe))
        cli('codesign', '--verify', '--strict', '--deep', app)
        cli('xcrun', 'lipo', '-verify_arch', 'arm64', join(app, exe))
        assert.match(
          cli('xcrun', 'vtool', '-show-build', join(app, exe)),
          /platform +IOSSIMULATOR/
        )
        sim('install', udid, app)
        const installed = sim('get_app_container', udid, bundle, 'app')
        assert.equal(plist(installed, 'CFBundleIdentifier'), bundle)
        cli('codesign', '--verify', '--strict', installed)
        const verify = () => assert.equal(hash(join(installed, exe)), digest)
        verify()
        return {
          digest,
          verify,
          launch: async ({ first, name, seed }) => {
            const socket = join(scratch, randomUUID() + '.sock')
            const out = run('xcrun', ['simctl', 'launch', udid, bundle], {
              ...Object.fromEntries(
                Object.entries(process.env).filter(
                  ([key]) => !key.startsWith('SIMCTL_CHILD_')
                )
              ),
              SIMCTL_CHILD_EXACT_AGENT: '1',
              SIMCTL_CHILD_EXACT_AGENT_SEED: String(seed),
              SIMCTL_CHILD_EXACT_AGENT_TIMING: 'agent',
              SIMCTL_CHILD_EXACT_AGENT_STORAGE: name,
              // vx-bot/NOTE: Exact treats even a zero value as a request to erase the scratch store.
              ...(first ? { SIMCTL_CHILD_EXACT_AGENT_STORAGE_FRESH: '1' } : {}),
              SIMCTL_CHILD_EXACT_AGENT_SOCKET: socket
            })
            const pid = Number(out.split(': ').at(-1))
            assert(pid > 0, 'iOS launch failed')
            return session({
              target: socket,
              pid,
              signal,
              shutdown: () => {
                try {
                  sim('terminate', udid, bundle)
                } catch (e) {
                  if (
                    !/found nothing to terminate|not running|No such process/i.test(
                      e.stderr ?? ''
                    )
                  )
                    throw e
                }
              }
            })
          }
        }
      }
    })
  } finally {
    sim('shutdown', udid)
    for (let i = 0; i < 80 && state() !== 'Shutdown'; i++) await delay(250)
    assert.equal(state(), 'Shutdown')
    console.log('Shutdown', model)
  }
}

const android = async ({ port, signal, execute }) => {
  const model = 'Medium_Phone_API_36.1',
    serial = 'emulator-5580'
  const adb = (...args) => cli('adb', '-s', serial, ...args)
  const sh = (...args) => adb('shell', ...args)
  const mapping = 'tcp:' + port
  assert(cli('emulator', '-list-avds').split(/\r?\n/).includes(model))
  capacity(null)
  checkProcessCapacity('android', cli, process.getuid())
  console.log('Starting read-only', model)
  const emulator = spawn(
    'emulator',
    [
      '-avd',
      model,
      '-read-only',
      '-no-snapshot',
      '-no-window',
      '-no-audio',
      '-no-boot-anim',
      '-port',
      '5580'
    ],
    { stdio: 'ignore' }
  )
  await once(emulator, 'spawn')
  const alive = () => emulator.exitCode === null && !emulator.signalCode
  let owned = false,
    reverse = false
  try {
    for (let i = 0; ; i++) {
      signal.throwIfAborted()
      assert(alive() && i < 150, 'Emulator startup failed')
      await delay(2000)
      try {
        if (adb('get-state') !== 'device') continue
      } catch {
        continue
      }
      assert.equal(adb('emu', 'avd', 'name').split(/\r?\n/)[0], model)
      owned = true
      if (sh('getprop', 'sys.boot_completed') === '1') break
    }
    assert(
      sh('getprop', 'ro.kernel.qemu') === '1' ||
        sh('getprop', 'ro.boot.qemu') === '1'
    )
    assert(
      sh('getprop', 'ro.product.cpu.abilist').split(',').includes('arm64-v8a')
    )
    const api = Number(sh('getprop', 'ro.build.version.sdk'))
    assert(api >= 31)
    const runtime =
      'Android ' + sh('getprop', 'ro.build.version.release') + ' API ' + api
    if (port !== undefined) {
      assert(Number.isInteger(port) && port >= 1024 && port <= 65535)
      adb('reverse', '--no-rebind', mapping, mapping)
      reverse = true
    }
    await execute({
      model,
      runtime,
      install: async ({ bundle, sha256: digest }, apk) => {
        assert.match(adb('install', apk), /Success/)
        const verify = () => {
          assert(alive())
          const file = sh('pm', 'path', bundle).match(
            /^package:(\/data\/app\/[a-zA-Z0-9~_./+=-]+\/base\.apk)$/
          )?.[1]
          assert(file && !file.includes('..'))
          assert.equal(sh('sha256sum', file).split(/\s/)[0], digest)
        }
        verify()
        return {
          digest,
          verify,
          launch: async ({ first, name, seed }) => {
            const socket = 'exact-agent-' + randomUUID()
            const out = sh(
              'am',
              'start',
              '-W',
              '-S',
              '--activity-clear-task',
              '-n',
              bundle + '/dev.exact.app.MainActivity',
              '--es',
              'agent',
              socket,
              '--es',
              'lower',
              '0',
              '--es',
              'x_agent',
              '1',
              '--es',
              'x_agent_seed',
              String(seed),
              '--es',
              'x_agent_storage',
              name,
              ...(first ? ['--es', 'x_agent_storage_fresh', '1'] : [])
            )
            assert.match(out, /^Status: ok\s*$/m)
            const pid = Number(sh('pidof', bundle))
            assert(pid > 0)
            const link = adb('forward', 'tcp:0', 'localabstract:' + socket)
            assert.match(link, /^\d+$/)
            return session({
              target: { port: Number(link), host: '127.0.0.1' },
              pid,
              signal,
              shutdown: () => {
                adb('forward', '--remove', 'tcp:' + link)
                sh('am', 'force-stop', bundle)
              }
            })
          }
        }
      }
    })
  } finally {
    if (alive()) {
      if (owned) {
        try {
          if (reverse) adb('reverse', '--remove', mapping)
        } finally {
          adb('emu', 'kill')
        }
      } else emulator.kill()
    }
    for (
      let i = 0;
      i < 120 && (alive() || cli('adb', 'devices').includes(serial));
      i++
    )
      await delay(500)
    assert(
      !alive() && !cli('adb', 'devices').includes(serial),
      'Emulator still active'
    )
    console.log('Shutdown', model)
  }
}
export const drive = opts =>
  opts.family === 'android' ? android(opts) : apple(opts)
