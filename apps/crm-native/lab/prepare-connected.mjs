import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

import {
  checkStagedInputs,
  stageCRM,
  verifyIOS
} from '../exact3/connected/inputs.mjs'

// vx-bot/NOTE: Ship only the explicit inputs in this list. Lab grants and SQLite files
// are created after extraction on the simulator machine.
process.umask(0o077)
const {
  TODO_API_BIN: api,
  VX_CRM_IOS_APP: ios,
  VX_CRM_ANDROID_STAGE: android,
  VX_DUO_HELPER: driver,
  VX_CRM_OUTPUT: out
} = process.env
assert(
  api && (ios || android),
  'Set TODO_API_BIN and VX_CRM_IOS_APP or VX_CRM_ANDROID_STAGE'
)
const root = resolve(import.meta.dirname, '../../..')
const workspace = mkdtempSync(
  join(realpathSync(out || tmpdir()), 'vx-crm-kit-')
)
const staged = join(workspace, 'inputs')
const source = resolve(import.meta.dirname, '../exact3/connected')
const hash = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
const cli = (command, ...args) =>
  execFileSync(command, args, { encoding: 'utf8' }).trim()
const copy = (from, name) => {
  assert(lstatSync(from).isFile() && !name.includes('..'))
  const dest = join(staged, name)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(from, dest)
}
const app = JSON.parse(readFileSync(join(source, 'app.json'), 'utf8'))
assert.equal(app.app.id, 'app.vezham.crm.exact3.lab')
assert.equal(cli('lipo', '-archs', api), 'arm64')
copy(api, 'todo-api')
copy(join(import.meta.dirname, 'verify-connected.mjs'), 'verify-connected.mjs')
const lab = 'apps/crm-native/lab/'
const tools = 'apps-internals/native-go/tools/lab/'
const expectedInputs = target =>
  stageCRM(mkdtempSync(join(workspace, target + '-')), target)
if (ios) {
  const expected = expectedInputs('ios')
  verifyIOS(ios, expected)
  assert.equal(basename(ios), 'CRM Notes Lab.app')
  cli('codesign', '--verify', '--strict', '--deep', ios)
  const info = JSON.parse(
    cli('plutil', '-convert', 'json', '-o', '-', join(ios, 'Info.plist'))
  )
  assert.equal(info.CFBundleIdentifier, app.app.id)
  assert.equal(info.CFBundleExecutable, 'CRM Notes Lab')
  assert.match(
    cli('xcrun', 'vtool', '-show-build', join(ios, info.CFBundleExecutable)),
    /platform IOSSIMULATOR/
  )
  cli(
    'ditto',
    '-c',
    '-k',
    '--keepParent',
    '--norsrc',
    ios,
    join(staged, 'ios.zip')
  )
  verifyIOS(ios, expected)
  for (const file of ['go.mjs', 'connected-ios.mjs'])
    copy(join(root, lab, file), file)
  copy(join(root, lab, 'Connected.swift'), 'Observe.swift')
  for (const file of [
    'project.pbxproj',
    'xcshareddata/xcschemes/Observe.xcscheme'
  ]) {
    const name = 'Observe.xcodeproj/' + file
    copy(join(root, 'vx/tools/native/ios-draft', name), name)
  }
  if (driver) {
    assert.equal(
      hash(driver),
      '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec'
    )
    copy(driver, 'hinge_helper.m')
    copy(join(root, tools, 'duo.mjs'), 'duo.mjs')
  }
}
if (android) {
  const check = JSON.parse(readFileSync(join(android, 'check.json'), 'utf8'))
  assert.equal(check.verdict, 'pass')
  assert.equal(check.result.errors, 0)
  assert.deepEqual(check.findings, [])
  assert.deepEqual(check.receipt.argv, [
    'exact',
    'check',
    'android',
    '--strict',
    '--json'
  ])
  const expected = expectedInputs('android')
  checkStagedInputs(android, expected)
  for (const { file } of expected) copy(join(android, file), 'project/' + file)
  checkStagedInputs(join(staged, 'project'), expected)
  for (const file of [
    lab + 'go.mjs',
    lab + 'connected-android.mjs',
    lab + 'inputs.mjs',
    'vx/tools/release/android-accessibility.mjs'
  ])
    copy(join(root, file), file)
}
const archive = join(workspace, 'crm-lab.tgz')
execFileSync('tar', ['-czf', archive, '-C', staged, '.'], {
  env: { ...process.env, COPYFILE_DISABLE: '1' }
})
console.log('Lab archive', archive)
console.log('SHA-256', hash(archive))
