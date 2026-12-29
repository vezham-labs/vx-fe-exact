import assert from 'node:assert/strict'

import {
  verifyAppleInfo,
  verifyApplePlan,
  verifyNotesDevicePlan
} from './apple-account.mjs'
import {
  apps,
  verifyAppleAccountModules,
  verifyNativeModules
} from './exact3-payload.mjs'

export const iosNames = Object.freeze({
  todos: 'Connected Todos',
  notes: 'Vezham Notes'
})

// vx-bot/NOTE: The public rehearsal takes no issuer, key or team input.
export const rehearsalSettings = Object.freeze({
  client: 'todos-apple',
  issuer: 'https://login.example.invalid',
  origin: 'https://api.example.invalid',
  prefix: 'TESTTEAM01'
})

// vx-bot/NOTE: Only the stock worker can supply the missing catalogue link. Never promote a blocked direct plan to a package.
export const verifyWorkerPlans = (product, device, direct) => {
  assert(Object.hasOwn(iosNames, product))
  if (product === 'todos')
    verifyApplePlan(device, rehearsalSettings, 'ios', false)
  else verifyNotesDevicePlan(device)
  assert.equal(device.host.engine, 'core')
  assert.equal(direct.state, 'blocked')
  assert.equal(direct.distributable, false)
  assert.equal(direct.module_link, false)
  assert.equal(direct.release, true)
  assert.equal(direct.flavor, 'release')
  assert.deepEqual(direct.blockers, [
    'Building an iOS release from source for this profile requires a per-app catalogue link on macOS with Xcode.'
  ])
  assert.deepEqual(
    direct.native_reasons.map(reason => reason.kind),
    ['release_requires_catalogue_link']
  )
  for (const key of [
    'target',
    'sdk',
    'profile',
    'build_mode',
    'info_plist',
    'grants',
    'plan_digest',
    'privacy_manifest'
  ]) {
    assert.deepEqual(direct[key], device[key], key)
  }
  assert.match(direct.privacy_manifest, /<plist /)
  assert.match(direct.entitlements, /<plist /)
}

export const verifyIosArchive = (product, info, modules) => {
  assert(Object.hasOwn(iosNames, product))
  assert.equal(info.MinimumOSVersion, '17.0')
  if (product === 'todos') {
    verifyAppleInfo(info, rehearsalSettings, 'ios')
    verifyAppleAccountModules('ios', modules)
    return
  }
  assert.equal(info.CFBundleIdentifier, apps.notes.id)
  assert(
    [iosNames.notes, apps.notes.executable].includes(info.CFBundleExecutable)
  )
  assert.equal(info.DTPlatformName, 'iphoneos')
  assert.deepEqual(info.UIDeviceFamily, [1, 2])
  assert.equal(info.CFBundleURLTypes, undefined)
  assert.equal(
    info.NSAppTransportSecurity?.NSAllowsArbitraryLoads ?? false,
    false
  )
  assert.equal(info.NSAppTransportSecurity?.NSExceptionDomains, undefined)
  assert(!Object.keys(info).some(key => key.startsWith('Vx')))
  verifyNativeModules('notes', 'ios', modules)
}
