import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  appleInfo,
  stageAppleDeployment
} from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import {
  manifest,
  verifyAppleAccountModules,
  verifyNativeModules
} from '../native-kit/exact3-payload.mjs'
import {
  verifyAppleAccess,
  verifyAppleInfo,
  verifyApplePlan
} from './apple-account.mjs'
import { productFiles } from './exact3-mac-fixtures.mjs'

const settings = {
  issuer: 'https://login.example.invalid',
  origin: 'https://api.example.invalid',
  client: 'todos-apple',
  prefix: 'TESTTEAM01'
}
const app = 'app.vezham.todos.exact3.connected'
const expected = {
  VxIssuer: settings.issuer,
  VxResourceOrigin: settings.origin,
  VxPublicClientID: settings.client,
  VxKeychainGroup: settings.prefix + '.' + app
}
const read = (dir, name) => readFileSync(join(dir, name), 'utf8')
const scratch = t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-apple-stage-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('Apple packaging rejects secrets and invalid public settings before staging any files', t => {
  const folder = join(scratch(t), 'unexpected')
  for (const value of [
    null,
    {},
    { ...settings, secret: 'ignored' },
    { ...settings, prefix: 'wrong' },
    { ...settings, prefix: 'a'.repeat(10) },
    { ...settings, client: ' ' },
    { ...settings, client: 'x'.repeat(129) },
    { ...settings, issuer: 'http://login.example.invalid' },
    { ...settings, issuer: 'https://login.example.invalid/authorize' },
    { ...settings, origin: 'https://a:b@api.example.invalid' },
    { ...settings, origin: 'https://api.example.invalid?a=b' },
    { ...settings, origin: 'https://localhost' }
  ]) {
    assert.throws(() => stageAppleDeployment(folder, 'macos', value))
    assert(!existsSync(folder))
  }
  assert.throws(() => stageAppleDeployment(folder, 'web', settings))
  assert(!existsSync(folder))
})
for (const target of ['macos', 'ios'])
  test(
    'Apple packaging stages only the system host, its callback grant and public settings on ' +
      target,
    t => {
      const dir = scratch(t)
      const source = join(dir, 'source')
      const copy = join(dir, 'copy')
      const root = stageAppleDeployment(source, target, settings)
      stageAppleDeployment(copy, target, settings)
      assert.deepEqual(manifest(source), manifest(copy))
      assert.throws(() => stageAppleDeployment(source, target, settings), {
        code: 'EEXIST'
      })
      const config = JSON.parse(read(source, 'app.json'))
      assert.equal(config.app.id, app)
      assert.deepEqual(Object.keys(config.host), [target])
      assert.deepEqual(config.grants, ['auth.redirect'])
      assert.deepEqual(config.host[target].infoPlist, expected)
      assert.deepEqual(appleInfo(settings), expected)
      assert.deepEqual(config.host[target].urlSchemes, [app])
      assert.equal(config.host[target].entitlements, undefined)
      assert.match(
        read(source, 'modules/todo-store/module.contract'),
        /^module:\n {2}requires auth\.redirect\n/
      )
      assert.match(read(root, 'Host.swift'), /SystemLogin\(window\)/)
      assert.doesNotMatch(
        read(root, 'Host.swift'),
        /Fixture|VX_TEST|127\.0\.0\.1/
      )
      assert.match(
        read(root, 'AppleLogin.swift'),
        /ASWebAuthenticationSession\(/
      )
      assert.match(
        read(root, 'Credential.swift'),
        /kSecUseDataProtectionKeychain/
      )
      if (target === 'ios')
        assert.deepEqual(config.host.ios.deviceFamily, ['iphone', 'ipad'])
    }
  )

test('Apple plans reject a successful CLI envelope with a blocked or unlinked app', () => {
  const ios = {
    build_mode: 'local-xcode',
    target: 'ios',
    flavor: 'development',
    profile: 'direct',
    release: false,
    info_plist: expected,
    sdk: 'device',
    module_link: true,
    host: { target: 'aarch64-apple-ios' },
    grants: ['module.local/todo-store'],
    plan_digest: 'a'.repeat(64)
  }
  const check = plan => verifyApplePlan(plan, settings, 'ios', false)
  check(ios)
  for (const patch of [
    { state: 'blocked' },
    { blockers: ['link'] },
    { sdk: 'simulator' },
    { module_link: false },
    { grants: [] },
    { host: null },
    { info_plist: {} },
    { release: true }
  ]) {
    assert.throws(() => check({ ...ios, ...patch }))
  }
  const mac = {
    build_mode: 'local-xcode',
    target: 'macos',
    flavor: 'release',
    profile: 'direct',
    release: true,
    info_plist: expected,
    state: 'prepared',
    blockers: []
  }
  verifyApplePlan(mac, settings, 'macos', true)
  assert.throws(() =>
    verifyApplePlan({ ...mac, state: 'unknown' }, settings, 'macos', true)
  )
  assert.throws(() =>
    verifyApplePlan(
      {
        ...mac,
        info_plist: { ...expected, VxIssuer: 'https://wrong.example.invalid' }
      },
      settings,
      'macos',
      true
    )
  )
})

test('Apple bundle checks reject unexpected callbacks, public settings and transport exceptions', () => {
  const info = {
    CFBundleIdentifier: app,
    CFBundleExecutable: 'ConnectedTodos',
    CFBundleURLTypes: [{ CFBundleURLSchemes: [app] }],
    ...expected
  }
  verifyAppleInfo(info, settings, 'macos')
  for (const bad of [
    { CFBundleIdentifier: 'other' },
    { CFBundleExecutable: 'other' },
    { CFBundleURLTypes: [] },
    { CFBundleURLTypes: [{ CFBundleURLSchemes: [app, 'other'] }] },
    { VxKeychainGroup: 'other' },
    { VxSecret: 'extra' },
    { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } },
    { NSAppTransportSecurity: { NSExceptionDomains: {} } }
  ]) {
    assert.throws(() => verifyAppleInfo({ ...info, ...bad }, settings, 'macos'))
  }
  const ios = { ...info, DTPlatformName: 'iphoneos', UIDeviceFamily: [1, 2] }
  verifyAppleInfo(ios, settings, 'ios')
  assert.throws(() =>
    verifyAppleInfo({ ...ios, UIDeviceFamily: [1] }, settings, 'ios')
  )
  assert.throws(() =>
    verifyAppleInfo(
      { ...ios, DTPlatformName: 'iphonesimulator' },
      settings,
      'ios'
    )
  )
})

test('Apple entitlement checks require the private app group and production access for each OS', () => {
  const identifier = expected.VxKeychainGroup
  const groups = [identifier]
  const mac = {
    'com.apple.application-identifier': identifier,
    'com.apple.security.app-sandbox': true,
    'com.apple.security.network.client': true,
    'keychain-access-groups': groups
  }
  const ios = {
    'application-identifier': identifier,
    'keychain-access-groups': groups
  }
  for (const [target, rights] of [
    ['macos', mac],
    ['ios', ios]
  ]) {
    const check = value => verifyAppleAccess(value, settings, target)
    check(rights)
    for (const key of Object.keys(rights)) {
      const invalid = { ...rights }
      delete invalid[key]
      assert.throws(() => check(invalid))
    }
    for (const bad of [
      { 'keychain-access-groups': [identifier, 'extra'] },
      { 'keychain-access-groups': ['other'] },
      { 'get-task-allow': true },
      { 'com.apple.security.get-task-allow': true }
    ]) {
      assert.throws(() => check({ ...rights, ...bad }))
    }
  }
})

test('Standalone and lab module receipts are not interchangeable', t => {
  const { metadata } = productFiles(t, 'todos')
  for (const target of ['macos', 'ios']) {
    const lab = { ...metadata, target }
    const app = {
      ...lab,
      grants: [{ kind: 'capability', name: 'auth.redirect' }]
    }
    verifyAppleAccountModules(target, app)
    verifyNativeModules('todos', target, lab)
    assert.throws(() => verifyAppleAccountModules(target, lab))
    assert.throws(() => verifyNativeModules('todos', target, app))
    assert.throws(() =>
      verifyAppleAccountModules(target, {
        ...app,
        grants: [...app.grants, ...app.grants]
      })
    )
    assert.throws(() =>
      verifyAppleAccountModules(target, {
        ...app,
        surface: {
          ...app.surface,
          entries: app.surface.entries.filter(
            entry => entry.symbol_name !== 'enter'
          )
        }
      })
    )
    assert.throws(() =>
      verifyAppleAccountModules(target, { ...app, implementations: {} })
    )
  }
})
