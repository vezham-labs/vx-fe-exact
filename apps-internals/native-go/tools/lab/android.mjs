import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

import { monitor, probe } from './probe.mjs'
import { reader } from './reader.mjs'

export const android = async ({
  base,
  build: spec,
  mode,
  signal,
  bridge,
  hash,
  cli,
  bundle,
  work
}) => {
  const { run, digest: expected } = spec
  const avd = 'Medium_Phone_API_36.1'
  const port = 5580
  const serial = 'emulator-' + port
  const adb = (...args) => cli('adb', '-s', serial, ...args)
  const sh = (...args) => adb('shell', ...args)
  const kit = join(base, run)
  const apk = join(kit, 'native-go.apk')
  const build = JSON.parse(fs.readFileSync(join(kit, 'build.json')))
  assert.equal(build.run, run)
  assert.equal(build.attempt, '1')
  assert.equal(build.project, 'native-go')
  assert.equal(build.bundle, bundle)
  assert.equal(build.trust, 'development')
  assert.equal(build.exact, '539a36b928b688ac3ec1ad776ac3521ba900d3c0')
  assert.equal(build.abi, 'arm64-v8a')
  assert.match(build.commit, /^[a-f0-9]{40}$/)
  assert.equal(build.sha256, expected)
  assert.equal(hash(apk), expected)
  assert(cli('emulator', '-list-avds').split(/\r?\n/).includes(avd))
  assert(
    !/^emulator-/m.test(cli('adb', 'devices')),
    'A virtual device is already running'
  )
  let link, reverse, result
  let emulator,
    forward,
    stream,
    owned = false
  const name = 'exact-agent-' + randomUUID()
  const file = fs.openSync(join(work, 'emulator.log'), 'wx')
  try {
    console.log('Boot read-only', avd)
    emulator = spawn(
      'emulator',
      [
        '-avd',
        avd,
        '-read-only',
        '-no-snapshot',
        ...(mode === 'verify' ? ['-no-window'] : []),
        '-no-audio',
        '-no-boot-anim',
        '-port',
        String(port)
      ],
      { stdio: ['ignore', file, file] }
    )
    fs.closeSync(file)
    let up = false
    for (let i = 0; i < 150; i++) {
      signal?.throwIfAborted()
      await delay(2000)
      if (emulator.exitCode !== null || emulator.signalCode)
        throw Error('Emulator stopped, inspect emulator.log')
      try {
        if (adb('get-state') !== 'device') continue
        if (adb('emu', 'avd', 'name').split(/\r?\n/)[0] !== avd)
          throw Error('AVD mismatch')
        owned = true
        if (sh('getprop', 'sys.boot_completed') === '1') {
          up = true
          break
        }
      } catch (e) {
        if (e.message === 'AVD mismatch') throw e
      }
    }
    assert(up, 'Emulator boot timed out')
    const api = sh('getprop', 'ro.build.version.sdk')
    const os = sh('getprop', 'ro.build.version.release')
    assert(
      Number(api) >= 31 &&
        sh('getprop', 'ro.product.cpu.abilist').split(',').includes(build.abi)
    )
    assert.equal(
      sh('getprop', 'ro.kernel.qemu') === '1' ||
        sh('getprop', 'ro.boot.qemu') === '1',
      true
    )
    console.log('Booted', avd, api, os)
    const path = () => sh('pm', 'path', bundle)
    const baseHash = () => {
      const found =
        /^package:(\/data\/app\/[a-zA-Z0-9~_./+=-]+\/base\.apk)$/.exec(path())
      assert(found && !found[1].includes('..'))
      return sh('sha256sum', found[1]).split(/\s/)[0]
    }
    if (sh('pm', 'list', 'packages', bundle).length === 0)
      assert.match(adb('install', apk), /Success/)
    assert.equal(baseHash(), expected)
    console.log('Confirmed APK', expected)

    const client = {
      protocol: 2,
      bundle,
      exact: build.exact,
      target: 'aarch64-linux-android',
      apkSHA256: expected
    }
    const invite = await bridge.control('/begin', { client, build: spec, mode })
    assert.equal(invite.project, spec.project ?? 'todos')
    link = await reader(bridge, client, invite)
    const mapping = 'tcp:' + link.port
    adb('reverse', '--no-rebind', mapping, mapping)
    reverse = mapping
    // vx-bot/NOTE: The activity needs the first preview while adb waits for launch.
    const start = async (action = 'start') => {
      const verify = mode === 'verify'
      const args = [
        '-s',
        serial,
        'shell',
        'am',
        'start',
        '-W',
        ...(action === 'start' ? [] : ['-S']),
        '--activity-clear-task',
        '-n',
        bundle + '/dev.exact.app.MainActivity',
        ...(verify ? ['--es', 'agent', name, '--es', 'lower', '0'] : []),
        '--es',
        'x_agent',
        verify ? '1' : 'live',
        ...(action === 'home'
          ? []
          : ['--es', 'x_dev_plan', 'http://127.0.0.1:' + link.port + '/'])
      ]
      const { stdout: launch } = await promisify(execFile)('adb', args, {
        encoding: 'utf8',
        timeout: 90000
      })
      assert.match(
        launch,
        /^Status: ok\s*$/m,
        'Android launch did not complete'
      )
      const time = Number(launch.match(/^WaitTime: (\d+)/m)?.[1])
      assert(Number.isSafeInteger(time))
      console.log('Android launch confirmed', time, 'ms')
      return time
    }
    const launchMs = await start()
    const pid = sh('pidof', bundle)
    assert.match(pid, /^\d+$/)
    let outcome
    if (mode === 'verify') {
      forward = adb('forward', 'tcp:0', 'localabstract:' + name)
      assert.match(forward, /^\d+$/)
      stream = connect(Number(forward), '127.0.0.1')
      await once(stream, 'connect')
      outcome = await probe({
        signal,
        stream,
        build: spec,
        linked: () => undefined,
        control: bridge.control,
        pid: Number(pid),
        android: true,
        check: link.check,
        verify: true
      })
      assert.equal(sh('pidof', bundle), pid)
    } else {
      const menu = controls(link, start)
      try {
        await monitor({
          signal,
          build: spec,
          control: bridge.control,
          check: link.check,
          command: menu.next
        })
      } finally {
        menu.close()
      }
    }
    assert.equal(baseHash(), expected)
    result = { ...outcome, api, avd, os, launchMs, commit: build.commit }
  } finally {
    stream?.destroy()
    if (forward)
      try {
        adb('forward', '--remove', 'tcp:' + forward)
      } catch {
        console.warn('Emulator connection closed during cleanup')
      }
    if (reverse)
      try {
        adb('reverse', '--remove', reverse)
      } catch {
        console.warn('Emulator connection closed during cleanup')
      }
    await link?.close().catch(() => console.warn('Worker was already closed'))
    if (owned)
      try {
        if (adb('emu', 'avd', 'name').split(/\r?\n/)[0] === avd)
          adb('emu', 'kill')
      } catch {
        console.warn('Emulator connection closed during cleanup')
      }
    if (emulator) {
      for (
        let i = 0;
        i < 90 && emulator.exitCode === null && !emulator.signalCode;
        i++
      )
        await delay(500)
      if (emulator.exitCode === null && !emulator.signalCode)
        emulator.kill('SIGTERM')
    }
    {
      for (let attempt = 0; attempt < 60; attempt++) {
        const exited =
          !emulator ||
          emulator.exitCode !== null ||
          Boolean(emulator.signalCode)
        if (exited && !cli('adb', 'devices').includes(serial)) break
        await delay(500)
      }
      assert(
        !emulator || emulator.exitCode !== null || emulator.signalCode,
        'Emulator process still running'
      )
      assert(
        !cli('adb', 'devices').includes(serial),
        'Emulator still connected'
      )
      console.log('STATE', avd, 'Shutdown')
    }
  }
  return result
}

// vx-bot/NOTE: Keep the stock reader's live project full-window. Only the trusted lab terminal can restart the selected emulator app.
export const controls = (
  link,
  start,
  input = process.stdin,
  log = console.log
) => {
  const help =
    'Android · p pause/resume · r reload live · h offline home · l session log · q disconnect'
  const terminal = createInterface({ input, terminal: false })
  let pending
  const events = []
  const record = text => {
    events.push(text)
    if (events.length > 16) events.shift()
    log(text)
  }
  let previous
  terminal.on('line', line => {
    pending = line.trim().toLowerCase()
  })
  log(help)
  return {
    next: async () => {
      const key = pending
      pending = undefined
      const { revision, compileFailure } = link.status()
      const status = compileFailure
        ? 'Build failed. Check the Nx terminal.'
        : 'Live revision ' + revision
      if (previous !== status) {
        record(status)
        previous = status
      }
      if (key === 'q') return 'quit'
      if (key === 'p')
        record(link.toggle() ? 'Refresh paused' : 'Refresh resumed')
      else if (key === 'l') log(events.join('\n'))
      else if (key === 'h' || key === 'r') {
        if (key === 'r' && compileFailure) {
          log('Fix the build before reloading.')
          return
        }
        await start(key === 'h' ? 'home' : 'reload')
        record(key === 'h' ? 'Offline examples' : 'Restarted live preview')
      } else if (key) log(help)
    },
    close: () => terminal.close()
  }
}
