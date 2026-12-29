import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { stageConnected } from '../../../../../vx/tools/native/exact3-stage.mjs'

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

// vx-bot/NOTE: Both sign-in checks compile the actual SQLite operations with the account provider in place of the ticket transport.
const selectAccount = store => {
  const original = readFileSync(store, 'utf8')
  const prefix = original.slice(
    0,
    once(original, '  private final class LocalOnly:')
  )
  const checks = 'try require(args.epoch, args.key)'
  const stamp = 'guard current()?.epoch == args.epoch'
  assert.equal(prefix.split(checks).length, 3)
  once(prefix, stamp)
  assert.doesNotMatch(prefix, /VX_TODO_REFERENCE|VX_TODO_PORT|__vx/)
  writeFileSync(
    store,
    [
      prefix
        .replaceAll(checks, 'try await require(args.epoch, args.key)')
        .replace(stamp, 'guard await account.checked(args.epoch) != nil'),
      '  let account = TodoAccount()',
      '  override func destroy() { account.destroy() }',
      '}'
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

export const stageAppleAccount = (dir, target) => {
  assert(['macos', 'ios'].includes(target))
  mkdirSync(dir, { mode: 0o700 })
  stageConnected(dir, target, { macOnly: target === 'macos' })
  const file = name => join(dir, name)
  const transform = (name, fn) =>
    writeFileSync(file(name), fn(readFileSync(file(name), 'utf8')))
  transform('app.contract', screen)
  transform('app.ts', adapter)
  transform('modules/todo-store/module.contract', text => {
    const method = 'async enter(account: string, workspace: string)'
    once(text, method)
    return text.replace(method, 'present enter(workspace: string)')
  })
  const root = file(
    'modules/todo-store/' + (target === 'ios' ? 'apple' : 'macos')
  )
  selectAccount(join(root, 'TodoStore.swift'))
  for (const key of [
    'Account.swift',
    'AppleLogin.swift',
    'Credential.swift',
    'Host.swift'
  ])
    copyFileSync(join(source, key), join(root, key))
  return root
}
