import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import { startLab } from './go.mjs'

// vx-bot/NOTE: Run only from a staged copy beside the pinned fold driver and XCTest observer.
const devices = {
  iphone: ['iPhone-17-Pro', '26-3'],
  ipad: ['iPad-Pro-11-inch-M5-12GB', '26-3'],
  duo: ['iPhone-Duo', '27-3']
}
const family = process.argv[2]
assert(Object.hasOwn(devices, family))
const [type, version] = devices[family]
const bundle = 'app.vezham.crm.exact3.lab'
const app = resolve('CRM Notes Lab.app')
const root = mkdtempSync(resolve(family + '-'))
const options = {
  encoding: 'utf8',
  timeout: 180000,
  maxBuffer: 16 * 1024 * 1024,
  stdio: 'pipe'
}
const cli = (tool, ...args) =>
  execFileSync('/usr/bin/' + tool, args, options).trim()
const sim = (...args) => cli('xcrun', 'simctl', ...args)
const hash = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
cli('codesign', '--verify', '--strict', '--deep', app)
assert.equal(
  cli(
    'plutil',
    '-extract',
    'CFBundleIdentifier',
    'raw',
    join(app, 'Info.plist')
  ),
  bundle
)
const products = resolve('crm-derived/Build/Products')
const specs = readdirSync(products).filter(x =>
  /^Observe_iphonesimulator[\d.]+-arm64\.xctestrun$/.test(x)
)
assert.equal(specs.length, 1)
const lab = await startLab(root)
const checks = []
let udid,
  started = false
try {
  udid = sim(
    'create',
    'VX CRM ' + family + ' ' + randomUUID().slice(0, 8),
    'com.apple.CoreSimulator.SimDeviceType.' + type,
    'com.apple.CoreSimulator.SimRuntime.iOS-' + version
  )
  assert.match(udid, /^[0-9A-F-]{36}$/i)
  sim('boot', udid)
  started = true
  sim('bootstatus', udid)
  sim('install', udid, app)
  const home = join(
    sim('get_app_container', udid, bundle, 'data'),
    'Documents',
    'crm-private'
  )
  let pid
  const launch = async () => {
    if (pid) sim('terminate', udid, bundle)
    lab.lease(home)
    const res = execFileSync(
      '/usr/bin/xcrun',
      ['simctl', 'launch', udid, bundle],
      { ...options, env: { ...process.env, SIMCTL_CHILD_VX_CRM_LAB: home } }
    )
    pid = Number(res.trim().split(': ').at(-1))
    assert(pid > 0)
    await wait(1850)
  }
  let fold
  if (family === 'duo') {
    const { hinge } =
      await import('../../../vx/tools/native-kit/testing/duo/duo.mjs')
    fold = hinge({ cli, sim, hash, scratch: root, udid })
  }
  const test = async (method, angle) => {
    if (fold) {
      assert.equal(fold(angle), angle)
      await wait(1250)
    }
    console.log(family, method, fold ? angle : '')
    const path = join(root, method + '.xcresult')
    let log
    try {
      log = cli(
        'xcodebuild',
        'test-without-building',
        '-xctestrun',
        join(products, specs[0]),
        '-destination',
        'id=' + udid,
        '-parallel-testing-enabled',
        'NO',
        '-only-testing:Observe/Observe/' + method,
        '-derivedDataPath',
        join(root, 'case-work'),
        '-resultBundlePath',
        path
      )
    } catch (e) {
      writeFileSync(
        join(root, method + '.log'),
        [e.stdout, e.stderr].join('\n')
      )
      throw Error('Inspect ' + path)
    }
    const result = JSON.parse(
      cli(
        'xcrun',
        'xcresulttool',
        'get',
        'test-results',
        'summary',
        '--compact',
        '--path',
        path
      )
    )
    assert(
      result.result === 'Passed' &&
        result.passedTests === 1 &&
        !result.skippedTests &&
        !result.failedTests
    )
    const width = Number(log.match(/VX_NOTE_WIDTH (\d+)/)?.[1])
    assert(width > 0)
    if (fold)
      assert.equal(
        Number(sim('spawn', udid, join(root, 'hinge_helper'), 'angle')),
        angle
      )
    checks.push({ method, pid, width, ...(fold ? { angle } : {}) })
    console.log('PASS', method, width)
  }
  await launch()
  await test('testDraft', 0)
  await lab.note('bob', {
    operation: randomUUID(),
    base: 0,
    note: 'Staff edit'
  })
  await launch()
  await test('testConflict', 130)
  await test('testCommit', 180)
  const note = await lab.note('bob')
  assert.equal(note.note, 'Send quote')
  assert.equal(note.version, 2)
  lab.rights('reader')
  await launch()
  await test('testReader', 0)
  if (fold) {
    assert(
      checks[1].width > checks[0].width && checks[2].width > checks[0].width
    )
    assert.equal(checks[0].width, checks[3].width)
  }
  const binary = cli(
    'plutil',
    '-extract',
    'CFBundleExecutable',
    'raw',
    join(app, 'Info.plist')
  )
  const report = {
    family,
    type,
    version,
    bundle,
    executable: hash(join(app, binary)),
    api: hash(process.env.TODO_API_BIN),
    checks,
    revision: note.version
  }
  writeFileSync(join(root, 'passed.json'), JSON.stringify(report) + '\n', {
    flag: 'wx'
  })
  console.log('PASS', JSON.stringify(report))
} finally {
  try {
    await lab.stop()
  } finally {
    if (started) sim('shutdown', udid)
    if (udid && /^[0-9A-F-]{36}$/i.test(udid)) sim('delete', udid)
  }
}
