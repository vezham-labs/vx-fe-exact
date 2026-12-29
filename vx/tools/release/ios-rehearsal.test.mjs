import assert from 'node:assert/strict'
import { test } from 'node:test'

import { appleInfo } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { verifyApplePlan } from './apple-account.mjs'
import { rehearsalSettings, verifyWorkerPlans } from './ios-rehearsal.mjs'

const device = {
  target: 'ios',
  sdk: 'device',
  profile: 'direct',
  build_mode: 'local-xcode',
  info_plist: appleInfo(rehearsalSettings),
  release: false,
  flavor: 'development',
  module_link: true,
  host: { engine: 'core', target: 'aarch64-apple-ios' },
  grants: ['module.local/todo-store'],
  plan_digest: 'a'.repeat(64),
  privacy_manifest: '<plist version="1.0"/>'
}
const direct = {
  ...device,
  state: 'blocked',
  distributable: false,
  module_link: false,
  host: null,
  release: true,
  flavor: 'release',
  blockers: [
    'Building an iOS release from source for this profile requires a per-app catalogue link on macOS with Xcode.'
  ],
  native_reasons: [{ kind: 'release_requires_catalogue_link' }],
  entitlements: '<plist version="1.0"/>'
}
test('only a missing catalogue link qualifies for a worker rehearsal', () => {
  verifyWorkerPlans(device, direct)
  assert.throws(
    () => verifyApplePlan(direct, rehearsalSettings, 'ios', true),
    /blocked/
  )
  for (const patch of [
    { blockers: [] },
    { blockers: [...direct.blockers, 'grant refused'] },
    { state: 'prepared' },
    { distributable: true },
    { native_reasons: [] },
    { release: false },
    { module_link: true },
    { privacy_manifest: 'different' },
    { entitlements: '' },
    { grants: [] },
    { info_plist: {} },
    { plan_digest: 'b'.repeat(64) },
    { sdk: 'simulator' }
  ])
    assert.throws(() => verifyWorkerPlans(device, { ...direct, ...patch }))
  assert.throws(() =>
    verifyWorkerPlans(
      { ...device, host: { ...device.host, engine: 'other' } },
      direct
    )
  )
  assert.throws(() =>
    verifyWorkerPlans({ ...device, module_link: false }, direct)
  )
})
