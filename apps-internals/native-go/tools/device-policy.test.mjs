import assert from 'node:assert/strict'
import { test } from 'node:test'

import { deviceBuild, deviceProfile } from './device-policy.mjs'

const certificate = 'A'.repeat(40)
const commit = '3'.repeat(40)
const profile = {
  certificates: [certificate],
  expires: '2031-01-01T00:00:00Z',
  devices: ['dedicated'],
  platforms: ['iOS'],
  debug: true,
  team: 'ABCD123456',
  teamEntitlement: 'ABCD123456',
  prefix: 'EFGH123456',
  app: 'EFGH123456.app.vezham.native.go'
}

test('a device build must be an unsigned Native Go kit for the selected revision', () => {
  const build = {
    commit,
    bundle: 'app.vezham.native.go',
    target: 'aarch64-apple-ios',
    platform: 'ios',
    requiresDevelopmentSigning: true
  }
  deviceBuild(build, commit)
  for (const override of [
    { commit: '1'.repeat(40) },
    { target: 'aarch64-apple-ios-sim' },
    { requiresDevelopmentSigning: false },
    { bundle: 'app.vezham.todos' }
  ])
    assert.throws(() => deviceBuild({ ...build, ...override }, commit))
})
test('signing needs an explicit development profile for this device, team and certificate', () => {
  const inspect = values =>
    deviceProfile(
      { ...profile, ...values },
      certificate,
      'dedicated',
      Date.parse('2026-01-01')
    )
  assert.deepEqual(inspect({}), {
    'application-identifier': profile.app,
    'com.apple.developer.team-identifier': profile.team,
    'get-task-allow': true
  })
  for (const override of [
    { certificates: [] },
    { devices: [] },
    { debug: false },
    { app: 'EFGH123456.*' },
    { team: 'ZZZZ123456' },
    { platforms: ['OSX'] },
    { expires: '2001-08-01' }
  ])
    assert.throws(() => inspect(override))
})
