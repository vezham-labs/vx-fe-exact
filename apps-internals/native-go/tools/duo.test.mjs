import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { previewTarget, register } from './catalog.mjs'
import { selectAppleDevice } from './lab/apple.mjs'
import { checkFolds, hinge, verifyFolds } from './lab/duo.mjs'
import { checkDuoReport, generatorFamilies, validateJob } from './lab/jobs.mjs'

test('Duo requires explicit selection and a separate reviewed kit', t => {
  assert.deepEqual(generatorFamilies('all'), ['iphone', 'ipad', 'android'])
  assert.deepEqual(generatorFamilies('duo'), ['duo'])
  assert.throws(() => generatorFamilies('iphone-duo'))
  const dir = mkdtempSync(join(tmpdir(), 'vx-duo-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'kits.json')
  const kit = { run: '51', digest: '1'.repeat(64) }
  const job = {
    ...kit,
    family: 'duo',
    project: 'field-notes',
    mode: 'verify',
    id: 'b'.repeat(32)
  }
  writeFileSync(file, JSON.stringify({ iphone: kit }))
  assert.throws(() => validateJob(job, file))
  writeFileSync(file, JSON.stringify({ duo: kit }))
  assert.deepEqual(validateJob(job, file), job)
  for (const diff of [
    { family: 'iphone' },
    { digest: 'a'.repeat(64) },
    { run: '52' },
    { udid: 'other' }
  ])
    assert.throws(() => validateJob({ ...job, ...diff }, file))
})

test('Duo is selected and reported only for the dedicated simulator profile', () => {
  const device = {
    name: 'iPhone Duo',
    r: 'com.apple.CoreSimulator.SimRuntime.iOS-27-3',
    deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-Duo',
    isAvailable: true
  }
  const r = 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  const phone = { name: 'iPhone 17 Pro', r, isAvailable: true }
  const pad = { name: 'iPad Pro 11-inch (M5)', r, isAvailable: true }
  const list = [phone, pad, device]
  for (const [family, item] of [
    ['duo', device],
    ['iphone', phone],
    ['ipad', pad]
  ])
    assert.equal(selectAppleDevice(family, list), item)
  for (const invalid of [
    [phone, pad],
    [device, device],
    [{ ...device, isAvailable: false }],
    [{ ...device, name: 'Other iPhone Duo' }],
    [{ ...device, r }],
    [
      {
        ...device,
        deviceTypeIdentifier:
          'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro'
      }
    ]
  ])
    assert.throws(() => selectAppleDevice('duo', invalid))
  const report = {
    model: device.name,
    runtime: device.r,
    deviceType: device.deviceTypeIdentifier
  }
  checkDuoReport(report)
  for (const field of Object.keys(report))
    assert.throws(() => checkDuoReport({ ...report, [field]: 'other' }))
})

test('a shared mini only boots the locally pinned Native Go Duo', () => {
  const pin = '01234567-89AB-4CDE-9012-3456789ABCDF'
  const target = {
    name: 'Vezham Native Go Duo',
    r: 'com.apple.CoreSimulator.SimRuntime.iOS-27-3',
    deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-Duo',
    isAvailable: true,
    udid: pin
  }
  const other = {
    ...target,
    name: 'iPhone Duo',
    udid: '11111111-1111-1111-1111-111111111111'
  }
  const list = [other, target]
  assert.equal(selectAppleDevice('duo', list, { shared: true, pin }), target)
  assert.equal(selectAppleDevice('duo', list, { pin }), target)
  assert.equal(selectAppleDevice('duo', list), other)
  for (const wrong of [undefined, '', 'bad', other.udid])
    assert.throws(() =>
      selectAppleDevice('duo', list, { shared: true, pin: wrong })
    )
  for (const changed of [
    { isAvailable: false },
    { r: 'old' },
    { deviceTypeIdentifier: 'other' },
    { name: other.name }
  ])
    assert.throws(() =>
      selectAppleDevice('duo', [other, { ...target, ...changed }], { pin })
    )
  const phone = {
    name: 'iPhone 17 Pro',
    r: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3',
    isAvailable: true
  }
  assert.equal(
    selectAppleDevice('iphone', [...list, phone], { shared: true, pin }),
    phone
  )
})

test('the new configuration preserves existing targets and rejects custom commands', () => {
  for (const path of [
    '../package.json',
    '../../../apps/todos-native/package.json'
  ]) {
    const pkg = JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
    assert.deepEqual(pkg.nx.targets['exact2-preview'], previewTarget())
    const { configurations: current } = pkg.nx.targets.preview
    assert.match(current.macos.command, /tools\/exact3\/dev\.mjs$/)
    if (pkg.name === 'native-go') {
      for (const family of ['iphone', 'ipad', 'duo']) {
        assert.equal(current[family].env.VX_LAB_FAMILY, family)
        assert.equal(current[family].command, 'node tools/exact3/ios-link.mjs')
      }
      assert.equal(
        current.android.command,
        'node tools/exact3/android.mjs --serve'
      )
    }
  }
  const args = ['field-notes', 'internal', 'ops/mobile']
  const current = register(
    { name: 'field-notes-native', private: true },
    ...args
  )
  assert.equal(
    current.nx.targets.preview.configurations.duo.command,
    'node ../../../../apps-internals/native-go/tools/preview.mjs duo'
  )
  const old = structuredClone(current)
  delete old.nx.targets.preview.configurations.duo
  assert.deepEqual(register(old, ...args), current)
  assert.deepEqual(register(current, ...args), current)
  old.nx.targets.preview.configurations.iphone.command = 'custom'
  assert.throws(
    () => register(old, ...args),
    /Refusing to replace preview target/
  )
})

test('Duo requires observed geometry, enabled Save and an intact draft on every display', async () => {
  let at = 0
  const calls = []
  const context = {
    fold: deg => {
      calls.push(deg)
      at = deg
    },
    ask: async ({ simulatorRotation }) =>
      simulatorRotation
        ? { angle: at === 130 ? 127.8 : at, inner: at !== 0, ready: true }
        : {
            env: {
              'device-posture': at === 130 ? 'folded' : 'continuous',
              'vertical-viewport-segments': 1,
              'horizontal-viewport-segments': at === 130 ? 2 : 1
            }
          },
    check: () => assert(calls.length <= 4),
    sample: async () => ({
      width: at === 0 ? 392 : 732,
      split: at !== 0,
      accessibilityTextSize: false
    })
  }
  const poses = await verifyFolds(context)
  assert.deepEqual(calls, [0, 130, 180, 0])
  assert.throws(() => checkFolds(poses.slice(1)))
  for (const invalid of [
    { requested: 42 },
    { posture: 'continuous' },
    { segments: 1 },
    { inner: false },
    { ready: false },
    { angle: 180 },
    { angle: null },
    { saveEnabled: false },
    { draftRetained: false },
    { split: false }
  ]) {
    const changed = structuredClone(poses)
    Object.assign(changed[1], invalid)
    assert.throws(() => checkFolds(changed))
  }
  calls.length = 0
  await assert.rejects(
    verifyFolds({
      ...context,
      sample: async () => {
        if (at === 130) throw Error('lost draft')
        return context.sample()
      }
    }),
    /lost draft/
  )
  assert.deepEqual(calls, [0, 130, 0])
})

test('Duo refuses an unreviewed driver before compiling or moving the hinge', () => {
  assert.throws(
    () => hinge({ cli: () => assert.fail(), hash: () => 'wrong' }),
    /Unexpected Exact/
  )
})
