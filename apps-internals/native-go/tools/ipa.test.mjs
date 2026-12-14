import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { deviceBuild, profileFor, validateIdentity } from './device-policy.mjs'
import { checkArchive, installMetadata, noLinks, packIPA } from './ipa.mjs'

const id = 'A'.repeat(40)
const now = Date.parse('2026-01-01')
const apple = {
  certificates: [id],
  devices: ['selected'],
  platforms: ['iOS'],
  debug: false,
  allDevices: false,
  beta: false,
  team: 'ABCD123456',
  teamEntitlement: 'ABCD123456',
  prefix: 'EFGH123456',
  app: 'EFGH123456.app.vezham.native.go',
  expires: '2027-01-01T00:00:00Z'
}
const record = {
  method: 'adhoc',
  bundle: 'app.vezham.native.go',
  target: 'aarch64-apple-ios',
  commit: '1'.repeat(40),
  sha256: 'd'.repeat(64),
  version: '0.1',
  build: '1',
  expires: apple.expires
}

test('only a matching distribution identity and selected Ad Hoc phone may sign', () => {
  const identities = ' 1) ' + id + ' "Apple Distribution: Example (ABCD123456)"'
  validateIdentity(identities, id, 'adhoc')
  assert.throws(() => validateIdentity(identities, id, 'development'))
  assert.throws(() => validateIdentity(identities, 'B'.repeat(40), 'adhoc'))
  assert.throws(() => validateIdentity(identities, id, 'store'))
  const inspect = over =>
    profileFor('adhoc', { ...apple, ...over }, id, 'selected', now)
  assert.deepEqual(inspect({}), {
    'application-identifier': apple.app,
    'com.apple.developer.team-identifier': apple.team,
    'get-task-allow': false
  })
  for (const value of [
    { devices: ['another'] },
    { devices: [] },
    { debug: true },
    { debug: undefined },
    { allDevices: true },
    { beta: true },
    { certificates: [] },
    { team: 'ZZZZ123456' },
    { app: 'EFGH123456.*' },
    { expires: '2025-01-01' },
    { platforms: ['OSX'] }
  ]) {
    assert.throws(() => inspect(value))
  }
})

test('install metadata binds a private device kit to the Native Go bundle and expiry', () => {
  deviceBuild(
    { ...record, platform: 'ios', requiresPrivateSigning: true },
    record.commit
  )
  installMetadata(record, now)
  for (const over of [
    { method: 'development' },
    { target: 'aarch64-apple-ios-sim' },
    { bundle: 'app.vezham.todos' },
    { sha256: '' },
    { build: '1&2' },
    { commit: 'unknown' },
    { version: '1.3<script>' },
    { expires: '2025-01-01' }
  ])
    assert.throws(() => installMetadata({ ...record, ...over }, now))
})

test(
  'IPA round-trip contains only Payload/NativeGo.app and preserves the executable',
  { skip: process.platform !== 'darwin' },
  t => {
    const temp = mkdtempSync(join(tmpdir(), 'vx-ipa-test-'))
    t.after(() => rmSync(temp, { recursive: true, force: true }))
    const app = join(temp, 'fixture.app'),
      out = join(temp, 'output')
    mkdirSync(app)
    mkdirSync(out)
    writeFileSync(join(temp, 'unrelated'), 'not for distribution')
    writeFileSync(join(app, 'NativeGo'), 'fixture', { mode: 0o755 })
    symlinkSync(join(temp, 'unrelated'), join(app, 'bad'))
    assert.throws(() => noLinks(app))
    rmSync(join(app, 'bad'))
    const saved = packIPA(app, out, temp)
    assert.equal(readFileSync(join(saved.app, 'NativeGo'), 'utf8'), 'fixture')
    execFileSync('test', ['-x', join(saved.app, 'NativeGo')])
    assert.throws(() => checkArchive(saved.ipa, 'native-go'))
    const list = execFileSync('unzip', ['-Z1', saved.ipa], { encoding: 'utf8' })
      .trim()
      .split('\n')
    assert.deepEqual(
      list.filter(name => !name.endsWith('/')),
      ['Payload/NativeGo.app/NativeGo']
    )
  }
)
