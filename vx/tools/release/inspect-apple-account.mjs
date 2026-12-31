import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import {
  apps,
  digest,
  verifyAppleAccountModules
} from '../native-kit/exact3-payload.mjs'
import {
  readPublicConfig,
  verifyAppleAccess,
  verifyAppleInfo
} from './apple-account.mjs'

const [, , mode] = process.argv
assert(
  process.argv.length === 3 && ['macos-unsigned', 'macos', 'ios'].includes(mode)
)
const mac = mode.startsWith('macos')
const signed = mode !== 'macos-unsigned'
const target = mac ? 'macos' : 'ios'
const settings = readPublicConfig(process.env.VX_TODOS_APPLE_CONFIG)
const dir = process.env.VX_TODOS_APPLE_BUNDLE
assert(
  dir &&
    isAbsolute(dir) &&
    dir.endsWith('.app') &&
    lstatSync(dir).isDirectory(),
  'Use an absolute .app directory'
)
const app = realpathSync(dir)
const root = mac ? join(app, 'Contents') : app
const jsonPlist = input =>
  JSON.parse(
    execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], {
      input,
      encoding: 'utf8'
    })
  )
const info = jsonPlist(readFileSync(join(root, 'Info.plist')))
verifyAppleInfo(info, settings, target)
const metadata = join(root, mac ? 'Resources' : '', 'ExactModules.json')
assert.equal(realpathSync(metadata), metadata)
verifyAppleAccountModules(target, JSON.parse(readFileSync(metadata, 'utf8')))
const binary = join(root, mac ? 'MacOS' : '', info.CFBundleExecutable)
assert.equal(realpathSync(binary), binary)
assert(lstatSync(binary).isFile())
const binarySha = digest(binary)
if (signed) {
  const team = process.env.VX_TODOS_APPLE_TEAM
  assert(
    typeof team === 'string' && /^[A-Z0-9]{10}$/.test(team),
    'Set the expected VX_TODOS_APPLE_TEAM separately from the App ID prefix'
  )
  const rule =
    '=anchor apple generic and identifier "' +
    apps.todos.id +
    '" and certificate leaf[subject.OU] = "' +
    team +
    '"'
  execFileSync('/usr/bin/codesign', [
    '--verify',
    '--deep',
    '--strict',
    '-R',
    rule,
    app
  ])
  const rights = jsonPlist(
    execFileSync('/usr/bin/codesign', ['--display', '--entitlements', '-', app])
  )
  verifyAppleAccess(rights, settings, target)
  assert.equal(rights['com.apple.developer.team-identifier'], team)
  console.log(
    'PASS signing team, signature and account entitlements',
    target,
    binarySha
  )
} else {
  const { verifyApp } = await import('./exact3-mac-inputs.mjs')
  assert.equal(verifyApp('todos', app), binary)
  console.log('PASS unsigned Mac metadata and linker stamp', binarySha)
}
assert.equal(digest(binary), binarySha)
