import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { stageConnected } from '../../../../../vx/tools/native-kit/exact3-stage.mjs'
import {
  buildAdapter,
  resolveProduct
} from '../../../../../vx/tools/native-kit/registry.mjs'
import { application, schema } from '../migrate.mjs'

const source = import.meta.dirname
const read = file => readFileSync(join(source, file), 'utf8')
const product = () => resolveProduct(resolve(source, '../../../../..'), 'todos')

const stageDatabase = root => {
  const definition = JSON.stringify(schema + ' STRICT')
  writeFileSync(
    join(root, 'Database.swift'),
    [
      read('Database.swift'),
      'extension WorkspaceDatabase {',
      '  static let schema = ' + definition,
      '  static let application = ' + application,
      '}',
      ''
    ].join('\n')
  )
}

const stageSignIn = (dir, target, mode) => {
  const adapter = buildAdapter(product(), target, mode)
  assert.equal(adapter.transport, 'https')
  assert.equal(adapter.storage, 'sqlite')
  mkdirSync(dir, { mode: 0o700 })
  stageConnected(dir, target, { macOnly: target === 'macos', mode })
  return name => join(dir, name)
}

export const stageAppleAccount = (dir, target) => apple(dir, target, 'account')
const apple = (dir, target, mode) => {
  assert(['macos', 'ios'].includes(target))
  const file = stageSignIn(dir, target, mode)
  const root = file(
    'modules/todo-store/' + (target === 'ios' ? 'apple' : 'macos')
  )
  stageDatabase(root)
  for (const key of [
    'Account.swift',
    'AppleLogin.swift',
    'Credential.swift',
    'Host.swift'
  ])
    copyFileSync(join(source, key), join(root, key))
  return root
}

// vx-bot/NOTE: Deployment values are compiled into Kotlin. Only public identifiers and canonical HTTPS origins belong here.
const publicOrigin = value => {
  assert.equal(typeof value, 'string')
  const url = new URL(value)
  assert.equal(url.protocol, 'https:')
  assert.equal(url.origin, value)
  assert.notEqual(url.port, '0')
  assert(url.hostname.length <= 253)
  const parts = url.hostname.split('.')
  assert(parts.length > 1 && /^[a-z]/.test(parts.at(-1)))
  for (const part of parts)
    assert(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
  return value
}

export const stageAndroidAccount = (dir, settings) => {
  assert.deepEqual(Object.keys(settings).sort(), ['client', 'issuer', 'origin'])
  const issuer = publicOrigin(settings.issuer)
  const origin = publicOrigin(settings.origin)
  const { client } = settings
  assert(typeof client === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(client))
  const file = stageSignIn(dir, 'android', 'deployment')
  const root = file('modules/todo-store/android')
  for (const key of ['Host.kt', 'Authorization.kt', 'Database.kt'])
    copyFileSync(join(source, 'android', key), join(root, key))
  const literal = value => JSON.stringify(value).replaceAll('$', '\\$')
  writeFileSync(
    join(root, 'Deployment.kt'),
    [
      'package exact.local.todo_store',
      '',
      'internal const val schema = ' + literal(schema + ' STRICT'),
      'internal const val application = ' + application,
      'internal val deployment = Deployment(' +
        [issuer, origin, client].map(literal).join(', ') +
        ')',
      ''
    ].join('\n'),
    { flag: 'wx' }
  )
  return root
}

// vx-bot/NOTE: These four values are public bundle metadata. Keep provider secrets and signing material outside the build inputs.
export const appleInfo = settings => {
  assert(
    settings &&
      Object.getPrototypeOf(settings) === Object.prototype &&
      Reflect.ownKeys(settings).length === 4 &&
      ['client', 'issuer', 'origin', 'prefix'].every(key =>
        Object.hasOwn(settings, key)
      ),
    'Expected only client, issuer, origin and prefix'
  )
  const { client, issuer, origin, prefix } = settings
  assert(
    typeof client === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(client),
    'Invalid public client ID'
  )
  assert(
    typeof prefix === 'string' && /^[A-Z0-9]{10}$/.test(prefix),
    'Expected the ten-character App ID prefix'
  )
  return {
    VxIssuer: publicOrigin(issuer),
    VxResourceOrigin: publicOrigin(origin),
    VxPublicClientID: client,
    VxKeychainGroup: prefix + '.' + product().applicationId
  }
}

export const stageAppleDeployment = (dir, target, settings) => {
  const infoPlist = appleInfo(settings)
  const adapter = buildAdapter(product(), target, 'deployment')
  const root = apple(dir, target, 'deployment')
  const file = join(dir, 'app.json')
  const app = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(app.app.id, adapter.applicationId)
  assert.deepEqual(Object.keys(app.host), [target])
  assert(
    !app.grants && !app.host[target].infoPlist && !app.host[target].urlSchemes
  )
  app.host[target].infoPlist = infoPlist
  app.host[target].urlSchemes = [app.app.id]
  app.grants = adapter.grants
  writeFileSync(file, JSON.stringify(app))
  return root
}
