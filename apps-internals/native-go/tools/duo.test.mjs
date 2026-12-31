import assert from 'node:assert/strict'
import { test } from 'node:test'

import { selectAppleDevice } from '../../../vx/tools/native-kit/testing/apple.mjs'
import { hinge } from '../../../vx/tools/native-kit/testing/duo/duo.mjs'
import { checkProfile } from '../../../vx/tools/native-kit/testing/ios-probe.mjs'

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
    name: 'Vezham Native Go Duo',
    runtime: device.r,
    type: device.deviceTypeIdentifier
  }
  checkProfile('duo', report)
  for (const field of Object.keys(report))
    assert.throws(() => checkProfile('duo', { ...report, [field]: 'other' }))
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

test('Duo drives the four reviewed poses and rejects a missing reading', () => {
  const calls = []
  const fold = hinge({
    cli: tool => assert(['xcrun', 'codesign'].includes(tool)),
    hash: () =>
      '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec',
    sim: (command, id, binary, action, angle) => {
      assert.equal(command, 'spawn')
      assert.equal(id, 'test')
      assert.equal(action, 'fold')
      calls.push(angle)
      return calls.length <= 4 ? angle : ''
    },
    scratch: '/unused',
    udid: 'test'
  })
  assert.deepEqual([0, 130, 180, 0].map(fold), [0, 130, 180, 0])
  assert.deepEqual(calls, ['0', '130', '180', '0'])
  assert.throws(() => fold(42))
  assert.throws(() => fold(0), /No hinge reading/)
})

test('Duo refuses an unreviewed driver before compiling or moving the hinge', () => {
  assert.throws(
    () => hinge({ cli: () => assert.fail(), hash: () => 'wrong' }),
    /Unexpected Exact/
  )
})
