import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import { appNodes } from '../../../vx/tools/release/android-accessibility.mjs'
import { freePort, startLab } from './go.mjs'

// vx-bot/NOTE: Synthetic contacts only. Own a fresh read-only emulator instance,
// two temporary reverse ports and a loopback session limited to three launches.
process.umask(0o077)
const root = mkdtempSync(resolve('android-'))
const apk = resolve('crm.apk'),
  bundle = 'app.vezham.crm.exact3.lab'
const avd = 'Medium_Phone_API_36.1',
  serial = 'emulator-5584'
const run = (tool, ...args) =>
  execFileSync(tool, args, {
    encoding: 'utf8',
    timeout: 45000,
    maxBuffer: 4 * 1024 * 1024,
    stdio: 'pipe'
  }).trim()
const hash = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
const digest = hash(apk)
const adb = (...args) => run('adb', '-s', serial, ...args)
const sh = (...args) => adb('shell', ...args)
const tools = join(process.env.ANDROID_HOME, 'build-tools/36.1.0')
run(join(tools, 'apksigner'), 'verify', apk)
assert.equal(
  run(join(tools, 'aapt2'), 'dump', 'badging', apk).match(
    /^package: name='([^']+)'/
  )?.[1],
  bundle
)
assert(
  !run('xcrun', 'simctl', 'list', 'devices', 'booted').includes('(Booted)')
)
assert(!run('adb', 'devices').includes(serial))
assert(run('emulator', '-list-avds').split('\n').includes(avd))
const memory = Number(
  run('memory_pressure', '-Q').match(/free percentage: (\d+)%/)?.[1]
)
assert(memory >= 40, 'Wait for memory headroom')
const log = openSync(join(root, 'emulator.log'), 'wx')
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
  { stdio: ['ignore', log, log] }
)
closeSync(log)
const alive = () => emulator.exitCode === null && emulator.signalCode === null
const known = () =>
  alive() && adb('emu', 'avd', 'name').split('\n')[0].trim() === avd
let started = false,
  lab,
  broker,
  checks,
  allow = false
const ports = []
const start = async () => {
  for (let i = 0; i < 110; i++) {
    await wait(1550)
    assert(alive(), 'AVD stopped')
    if (!run('adb', 'devices').includes(serial + '\tdevice')) continue
    if (sh('getprop', 'sys.boot_completed') === '1') {
      assert(known())
      started = true
      break
    }
  }
  assert(started, 'Android boot timed out')
  assert.equal(sh('getprop', 'ro.product.cpu.abi'), 'arm64-v8a')
  assert.equal(sh('pm', 'list', 'packages', bundle), '')
  assert.match(adb('install', apk), /Success/)
  const file = sh('pm', 'path', bundle).match(
    /^package:(\/data\/app\/[a-zA-Z0-9~_./+=-]+\/base\.apk)$/
  )?.[1]
  assert(file && !file.includes('..'))
  assert.equal(sh('sha256sum', file).split(/\s/)[0], digest)
  lab = await startLab(root)
  const port = await freePort()
  const reverse = (local, remote) => {
    assert(!adb('reverse', '--list').includes('tcp:' + local + ' '))
    adb('reverse', '--no-rebind', 'tcp:' + local, 'tcp:' + remote)
    ports.push(local)
  }
  broker = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (
      !allow ||
      req.method !== 'GET' ||
      req.url !== '/__vx/crm/session' ||
      req.headers.host !== '127.0.0.1:48786' ||
      req.headers['x-vx-lab'] !== 'crm' ||
      req.headers.origin ||
      req.headers.cookie
    )
      return res.writeHead(403).end()
    allow = false
    lab.lease(join(root, 'app'))
    res
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(readFileSync(join(root, 'app/lease.json')))
  })
  broker.listen(port, '127.0.0.1')
  await once(broker, 'listening')
  reverse(48786, port)
  reverse(lab.port, lab.port)
}
let pid
const launch = async () => {
  assert(known())
  if (pid) sh('am', 'force-stop', bundle)
  allow = true
  sh('am', 'start', '-W', '-n', bundle + '/exact.android.ExactActivity')
  await wait(1500)
  const next = sh('pidof', bundle)
  assert(/^\d+$/.test(next) && pid !== next)
  pid = next
}
const active = () => {
  assert(known() && sh('pidof', bundle) === pid)
  assert(
    sh('dumpsys', 'activity', 'activities')
      .split('\n')
      .some(
        line =>
          /mResumedActivity|topResumedActivity/.test(line) &&
          line.includes(bundle + '/')
      )
  )
}
const match = (rows, key) =>
  rows.find(
    n =>
      [n.text, n['content-desc'], n['resource-id']].includes(key) ||
      n['resource-id']?.endsWith('/' + key)
  )
const see = async (...labels) => {
  for (let i = 0; i < 5; i++) {
    await wait(440)
    active()
    const rows = appNodes(
      adb('exec-out', 'uiautomator', 'dump', '/dev/tty'),
      bundle
    )
    if (labels.every(label => match(rows, label))) return rows
    if (i === 4) writeFileSync(join(root, 'failed.json'), JSON.stringify(rows))
  }
  throw Error('Missing ' + labels.join(', ') + ' in ' + root)
}
const tap = async key => {
  const node = match(await see(key), key)
  assert.equal(node.enabled, 'true')
  const [x, y, right, bottom] = node.bounds.match(/\d+/g).map(Number)
  assert(right > x && bottom > y)
  active()
  sh(
    'input',
    'tap',
    String(Math.floor((x + right) / 2)),
    String(Math.floor((y + bottom) / 2))
  )
  await wait(410)
}
try {
  await start()
  await launch()
  await see('CRM notes', 'Revision 0')
  await tap('New note')
  const fields = await see('CRM notes')
  assert(
    fields.some(
      n => n.class === 'android.widget.EditText' && n.focused === 'true'
    )
  )
  active()
  sh('input', 'text', 'Send%squote')
  await see('Send quote')
  if (
    /mInputShown=true|isInputViewShown=true/.test(sh('dumpsys', 'input_method'))
  )
    sh('input', 'keyevent', 'KEYCODE_BACK')
  await tap('Save offline')
  await see('Send quote', 'Sync')
  console.log('PASS Android queued')
  await lab.note('bob', {
    operation: randomUUID(),
    base: 0,
    note: 'Staff edit'
  })
  await launch()
  await see('Send quote', 'Sync')
  await tap('Sync')
  await see('Staff edit', 'Send quote', 'Use remote', 'Keep mine')
  console.log('PASS Android restart and conflict')
  await tap('Keep mine')
  await tap('Sync')
  await see('Revision 2', 'Send quote')
  const note = await lab.note('bob')
  assert.equal(note.version, 2)
  assert.equal(note.note, 'Send quote')
  lab.rights('reader')
  await launch()
  const view = await see('Read only', 'Revision 2', 'Send quote')
  for (const key of ['Save offline', 'New note', 'Sync'])
    assert(!match(view, key))
  assert(!allow)
  checks = {
    avd,
    bundle,
    api: hash(process.env.TODO_API_BIN),
    apk: digest,
    revision: note.version,
    checks: ['draft', 'conflict', 'commit', 'reader']
  }
} finally {
  broker?.close()
  broker?.closeAllConnections()
  try {
    await lab?.stop()
  } finally {
    if (alive()) {
      const closed = once(emulator, 'close')
      if (started && known()) {
        try {
          for (const port of ports) adb('reverse', '--remove', 'tcp:' + port)
        } finally {
          adb('emu', 'kill')
        }
      } else emulator.kill('SIGTERM')
      await Promise.race([closed, wait(40000, null, { ref: false })])
    }
  }
}
assert(!alive() && !run('adb', 'devices').includes(serial))
writeFileSync(join(root, 'passed.json'), JSON.stringify(checks) + '\n', {
  flag: 'wx'
})
console.log('PASS', JSON.stringify(checks))
