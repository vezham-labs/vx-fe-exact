import assert from 'node:assert/strict'

import {
  releaseApps as apps,
  hash,
  iosNames,
  verifyAppleAccountModules,
  verifyNativeModules
} from '../native-kit/exact3-payload.mjs'
import {
  verifyAppleInfo,
  verifyApplePlan,
  verifyNotesDevicePlan
} from './apple-account.mjs'

// vx-bot/NOTE: The public rehearsal takes no issuer, key or team input.
export const rehearsalSettings = Object.freeze({
  client: 'todos-apple',
  issuer: 'https://login.example.invalid',
  origin: 'https://api.example.invalid',
  prefix: 'TESTTEAM01'
})

// vx-bot/NOTE: Pin both plan outputs from Exact 55ff8f57. Development includes
// the image reader. A blocked release has no template and only grant-derived reasons.
const privacy = {
  development:
    'c708a6cff73398fee755667344f6450544304b8f40720144511735196ae0e550',
  localModule:
    'de7c8e573d21cc8e7bdde7e42caa1f04580d6f7e4c2f2aaf9964d9e8f493fd65',
  persistent: 'a02fa30f988e6c2422bcd238caa8ffcf2f222de8160932bb668da6a084ff3a1c'
}

// vx-bot/NOTE: Only the stock worker can supply the missing catalogue link. Never promote a blocked direct plan to a package.
export const verifyWorkerPlans = (product, device, direct) => {
  assert(Object.hasOwn(iosNames, product))
  if (product === 'todos')
    verifyApplePlan(device, rehearsalSettings, 'ios', false)
  else if (product === 'crm') {
    assert.equal(device.target, 'ios')
    assert.equal(device.sdk, 'device')
    assert.equal(device.profile, 'direct')
    assert.equal(device.release, false)
    assert.equal(device.build_mode, 'local-xcode')
    assert.equal(device.host?.target, 'aarch64-apple-ios')
    // vx-bot/NOTE: Exact links the CRM app.ts runtime and custom data sources.
    // This does not grant any local module or network capability.
    assert.equal(device.module_link, true)
    assert.equal(device.stampable, false)
    assert.equal(device.distributable, false)
    assert.equal(device.flavor, 'development')
    assert.deepEqual(
      device.native_reasons.map(r => r.kind),
      ['ibex_runtime_unlinked', 'app_data_source']
    )
    assert.deepEqual(device.info_plist, {})
    assert.deepEqual(device.grants, ['storage.persist'])
    assert.match(device.plan_digest, /^[a-f0-9]{64}$/)
  } else verifyNotesDevicePlan(device)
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
    'plan_digest'
  ]) {
    assert.deepEqual(direct[key], device[key], key)
  }
  assert.equal(
    hash(device.privacy_manifest),
    privacy.development,
    'development privacy manifest'
  )
  assert.equal(
    hash(direct.privacy_manifest),
    product === 'crm' ? privacy.persistent : privacy.localModule,
    'release privacy manifest'
  )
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
  assert.equal(info.CFBundleIdentifier, apps[product].id)
  assert(
    [iosNames[product], apps[product].executable].includes(
      info.CFBundleExecutable
    )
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
  verifyNativeModules(product, 'ios', modules)
}
