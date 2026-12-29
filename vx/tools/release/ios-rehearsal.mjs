import assert from 'node:assert/strict'

import { verifyApplePlan } from './apple-account.mjs'

// vx-bot/NOTE: The public rehearsal takes no issuer, key or team input.
export const rehearsalSettings = Object.freeze({
  client: 'todos-apple',
  issuer: 'https://login.example.invalid',
  origin: 'https://api.example.invalid',
  prefix: 'TESTTEAM01'
})

// vx-bot/NOTE: Only the stock worker can supply the missing catalogue link. Never promote a blocked direct plan to a package.
export const verifyWorkerPlans = (device, direct) => {
  verifyApplePlan(device, rehearsalSettings, 'ios', false)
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
