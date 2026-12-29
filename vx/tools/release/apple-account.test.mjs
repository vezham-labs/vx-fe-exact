import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  appleInfo,
  stageAppleDeployment
} from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { manifest } from './exact3-payload.mjs'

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
