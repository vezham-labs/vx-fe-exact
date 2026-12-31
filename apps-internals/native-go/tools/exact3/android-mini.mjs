import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { closeSync, mkdtempSync, openSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import { appNodes } from '../../../../vx/tools/native-kit/android-accessibility.mjs'
import {
  bundle,
  interactions,
  registered,
  target,
  verifyAndroidKit
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  checkProcessCapacity,
  labEndpoint
} from '../../../../vx/tools/native-kit/testing/jobs.mjs'
import { connection } from '../lab/link.mjs'
import { finishAndroid, observeAndroid } from './android-observe.mjs'
import { recoverControl } from './mobile-recovery.mjs'

process.umask(0o077)
const { env } = process
const dir = resolve(env.VX_KIT_DIR)
const receipt = env.VX_ANDROID_RECEIPT_SHA256
const kit = verifyAndroidKit(dir, receipt)
const { address, port } = labEndpoint(env.VX_LAB_ADDRESS, env.VX_LAB_PORT)
const control = interactions
  ? undefined
  : recoverControl(connection(env.VX_LAB_TLS, address, port).control)
const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: 'utf8',
    timeout: 90000,
    maxBuffer: 2 * 1024 * 1024
  }).trim()
const avd = 'Medium_Phone_API_36.1',
  serial = 'emulator-5584'
const adb = (...args) => run('adb', '-s', serial, ...args)
const sh = (...args) => adb('shell', ...args)
assert(
  !run('adb', 'devices').includes('emulator-'),
  'Wait for the active emulator'
)
assert(
  !run('/usr/bin/xcrun', 'simctl', 'list', 'devices', 'booted').includes(
    '(Booted)'
  ),
  'Wait for Apple simulators'
)
assert(run('emulator', '-list-avds').split('\n').includes(avd))
checkProcessCapacity('android', run, process.getuid())
const free = Number(
  run('memory_pressure', '-Q').match(/free percentage: (\d+)%/)?.[1]
)
assert(free >= 45, 'Wait for memory headroom')
const scratch = mkdtempSync(join(tmpdir(), 'vx-go-avd-'))
const fd = openSync(join(scratch, 'emulator.log'), 'wx')
console.log('Booting disposable Android instance', free, kit.commit, scratch)
const emulator = spawn(
  'emulator',
  [
    '-avd',
    avd,
    '-read-only',
    '-no-snapshot',
    '-no-window',
    '-no-audio',
    '-no-boot-anim',
    '-port',
    '5584'
  ],
  { stdio: ['ignore', fd, fd] }
)
closeSync(fd)
let finalRow
let started = false
const alive = () => emulator.exitCode === null && emulator.signalCode === null
const known = () =>
  alive() && adb('emu', 'avd', 'name').split('\n')[0].trim() === avd
try {
  for (let n = 0; n < 120; n++) {
    await wait(1800)
    assert(alive(), 'AVD exited')
    if (
      !run('adb', 'devices')
        .split('\n')
        .some(s => s.startsWith(serial + '\tdevice'))
    )
      continue
    assert(known())
    if (sh('getprop', 'sys.boot_completed') === '1') {
      started = true
      break
    }
  }
  assert(started)
  await wait(1800)
  assert(known())
  assert.equal(sh('getprop', 'ro.build.version.sdk'), '36')
  assert.equal(sh('getprop', 'ro.hardware'), 'ranchu')
  assert.equal(sh('getprop', 'ro.product.cpu.abi'), 'arm64-v8a')
  assert.equal(
    sh('pm', 'list', 'packages', bundle),
    '',
    'Existing lab app, no install'
  )
  assert.match(adb('install', join(dir, 'native-go.apk')), /Success/)
  const own = () => {
    assert(known())
    const file = sh('pm', 'path', bundle).match(
      /^package:(\/data\/app\/[a-zA-Z0-9~_./+=-]+\/base\.apk)$/
    )?.[1]
    assert(file && !file.includes('..'))
    assert.equal(sh('sha256sum', file).split(/\s/)[0], kit.sha256)
  }
  const productTest = interactions
    ? async ({ initial, apply, ...api }) => {
        const { runInteractions } = await import('./registered-check.mjs')
        const { exercise } = await import(
          `../../../../apps/${registered}-native/lab/android.mjs`
        )
        return runInteractions({
          platform: target,
          initial,
          apply,
          device: { family: 'android', avd },
          kit: receipt,
          root: scratch,
          exercise: status => exercise({ ...api, status, root: scratch })
        })
      }
    : undefined
  finalRow = await observeAndroid({
    adb,
    own,
    control,
    receipt,
    appNodes,
    productTest
  })
} finally {
  if (alive()) {
    const closed = once(emulator, 'close')
    if (started && known()) adb('emu', 'kill')
    else emulator.kill('SIGTERM')
    await Promise.race([closed, wait(40000, null, { ref: false })])
    assert(!alive(), 'Check the dedicated emulator')
  }
}
await finishAndroid({
  row: finalRow,
  receipt,
  control,
  alive,
  serial,
  devices: () => run('adb', 'devices')
})
console.log(
  'PASS',
  finalRow.status.generation,
  'changes verified in one Android process and dedicated AVD closed'
)
