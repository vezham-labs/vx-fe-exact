import assert from 'node:assert/strict'

import { duo } from './jobs.mjs'

const profiles = {
  iphone: {
    model: 'iPhone 17 Pro',
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  },
  ipad: {
    model: 'iPad Pro 11-inch (M5)',
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  },
  duo
}

export const selectAppleDevice = (
  family,
  list,
  { shared = false, pin } = {}
) => {
  assert(Object.hasOwn(profiles, family), 'Unknown Apple simulator target')
  const { model, runtime, deviceType } = profiles[family]
  const dedicated = family === 'duo' && (shared || pin !== undefined)
  if (dedicated)
    assert.match(
      pin ?? '',
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
      'Set VX_LAB_DUO_UDID on the mini for its dedicated Vezham Native Go Duo'
    )
  const name = dedicated ? 'Vezham Native Go Duo' : model
  const matches = list.filter(
    x =>
      x.isAvailable &&
      x.name === name &&
      (!dedicated || x.udid === pin) &&
      x.r === runtime &&
      (!deviceType || x.deviceTypeIdentifier === deviceType)
  )
  assert.equal(
    matches.length,
    1,
    'Expected one available ' + name + ' on ' + runtime
  )
  return matches[0]
}
