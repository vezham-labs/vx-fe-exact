import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { stageConnected } from '../../../../../vx/tools/native-kit/exact3-stage.mjs'
import { application, schema } from '../migrate.mjs'

const source = import.meta.dirname
const read = file => readFileSync(join(source, file), 'utf8')
const once = (text, marker) => {
  const index = text.indexOf(marker)
  assert(
    index >= 0 && index === text.lastIndexOf(marker),
    'Expected one ' + marker
  )
  return index
}
const replace = (text, from, until, value) => {
  const start = once(text, from)
  const end = once(text, until)
  assert(start < end)
  return text.slice(0, start) + value + text.slice(end)
}

// vx-bot/NOTE: The standalone host uses the same lookup, CAS and schema checks as the lab.
// Change only the path source, authorization and additional single-workspace constraints.
const selectAccount = store => {
  const original = readFileSync(store, 'utf8')
  const prefix = original.slice(
    0,
    once(original, '  private final class LocalOnly:')
  )
  const checks = 'try require(args.epoch, args.key)'
  const stamp = 'guard current()?.epoch == args.epoch'
  assert.equal(prefix.split(checks).length, 3)
  assert.equal(prefix.split('return try withStore(').length, 3)
  once(prefix, stamp)
  const located = replace(
    prefix,
    '  private func withStore<T>(',
    '    defer { sqlite3_close(handle) }',
    [
      '  private func withStore<T>(_ location: WorkspaceDatabase.Location, _ write: Bool,',
      '                            _ work: (OpaquePointer) throws -> T) throws -> T {',
      '    var handle: OpaquePointer?',
      '    let result = sqlite3_open_v2(location.path, &handle, WorkspaceDatabase.flags, nil)',
      ''
    ].join('\n')
  )
  const provider = located
    .replace(/\/\/ vx-bot\/NOTE: The lab supplies .*\n/, '')
    .replaceAll(
      checks,
      'let location = try await require(args.epoch, args.key)'
    )
    .replaceAll('return try withStore(', 'return try withStore(location, ')
    .replace(stamp, 'guard await account.checked(args.epoch) != nil')
    .replace(
      '    let output = try work(db)',
      [
        '    guard try query(db, "SELECT sql FROM sqlite_schema WHERE name = \'snapshots\'", []) == WorkspaceDatabase.schema,',
        '          try query(db, "SELECT count(*) FROM snapshots WHERE id IS NOT ? OR id IS NOT scope_key", [location.scope]) == "0"',
        '      else { throw Failure.database }',
        '    let output = try work(db)'
      ].join('\n')
    )
  once(provider, 'WorkspaceDatabase.schema')
  assert.doesNotMatch(provider, /VX_TODO_|__vx/)
  writeFileSync(
    store,
    [
      provider,
      '  let account = TodoAccount()',
      '  override func destroy() { account.destroy() }',
      '}'
    ].join('\n')
  )
}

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

const screen = view => {
  let page = 'use { enter } from "local/todo-store"\n\n' + view
  page = replace(
    page,
    '  derive busy =',
    '  task deadline ',
    read('signin.contract')
  )
  page = replace(page, '  action choose(', '  action switched:', '')
  page = replace(
    page,
    '          text "Choose a workspace"',
    '        if !failed(data) && !pending(data) && !hiding && !data.choose:',
    read('workspace.contract')
  )
  page = page
    .replace('Sync to share local changes.', '')
    .replace('Local workspace', 'Workspace ready')
  assert.doesNotMatch(page, /chooseProfile|Alice|Bob|local test/i)
  return page
}

const adapter = text => {
  let output = text.replace('  enter,\n', '')
  output = replace(
    output,
    'export const chooseProfile',
    'export const localTasks',
    read('confirm.ts.template')
  )
  output = replace(
    output,
    '  const label =',
    '  return {\n    choose: false,',
    "  const label = user.accountId + ' · ' + user.workspaceId\n"
  )
  assert.doesNotMatch(output, /chooseProfile|enter\(|Alice|Bob|local test/i)
  return output
}

const stageSignIn = (dir, target) => {
  mkdirSync(dir, { mode: 0o700 })
  stageConnected(dir, target, { macOnly: target === 'macos' })
  const file = name => join(dir, name)
  const transform = (name, fn) =>
    writeFileSync(file(name), fn(readFileSync(file(name), 'utf8')))
  transform('app.contract', view => {
    const page = screen(view)
    return target === 'android'
      ? page.replace('symbol:sf/checklist', 'symbol:checkmark')
      : page
  })
  transform('app.ts', adapter)
  transform('modules/todo-store/module.contract', text => {
    const method = 'async enter(account: string, workspace: string)'
    once(text, method)
    return text.replace(method, 'present enter(workspace: string)')
  })
  return file
}

export const stageAppleAccount = (dir, target) => {
  assert(['macos', 'ios'].includes(target))
  const file = stageSignIn(dir, target)
  const root = file(
    'modules/todo-store/' + (target === 'ios' ? 'apple' : 'macos')
  )
  selectAccount(join(root, 'TodoStore.swift'))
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
  const file = stageSignIn(dir, 'android')
  const root = file('modules/todo-store/android')
  for (const key of [
    'Host.kt',
    'Authorization.kt',
    'Database.kt',
    'TodoStore.kt'
  ])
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
    VxKeychainGroup: prefix + '.app.vezham.todos.exact3.connected'
  }
}

export const stageAppleDeployment = (dir, target, settings) => {
  const infoPlist = appleInfo(settings)
  const root = stageAppleAccount(dir, target)
  const file = join(dir, 'app.json')
  const app = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(app.app.id, 'app.vezham.todos.exact3.connected')
  assert.deepEqual(Object.keys(app.host), [target])
  assert(
    !app.grants && !app.host[target].infoPlist && !app.host[target].urlSchemes
  )
  app.host[target].infoPlist = infoPlist
  app.host[target].urlSchemes = [app.app.id]
  app.grants = ['auth.redirect']
  const path = join(root, '..', 'module.contract')
  const contract = readFileSync(path, 'utf8')
  once(contract, 'module:\n')
  writeFileSync(
    path,
    contract.replace('module:\n', 'module:\n  requires auth.redirect\n')
  )
  writeFileSync(file, JSON.stringify(app))
  return root
}
