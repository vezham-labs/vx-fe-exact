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
  checkAndroidReceipt,
  checkBundleInfo,
  checkStagedInputs,
  crmName,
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
const packageInputs = workspace => {
  const output = join(workspace, 'crm-lab.tgz')
  execFileSync(
    '/usr/bin/tar',
    ['-czf', output, '-C', join(workspace, 'inputs'), '.'],
    {
      env: { PATH: '/usr/bin:/bin', COPYFILE_DISABLE: '1' }
    }
  )
  return output
}
const workspace = mkdtempSync(
  join(realpathSync(out || tmpdir()), 'vx-crm-kit-')
)
const staged = join(workspace, 'inputs')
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
assert.equal(cli('/usr/bin/lipo', '-archs', api), 'arm64')
copy(api, 'todo-api')
copy(join(import.meta.dirname, 'verify-connected.mjs'), 'verify-connected.mjs')
const lab = 'apps/crm-native/lab/'
const tools = 'apps-internals/native-go/tools/lab/'
const expectedInputs = target =>
  stageCRM(mkdtempSync(join(workspace, target + '-')), target)
if (ios) {
  const expected = expectedInputs('ios')
  verifyIOS(ios, expected)
  assert.equal(basename(ios), crmName + '.app')
  cli('/usr/bin/codesign', '--verify', '--strict', '--deep', ios)
  checkBundleInfo(
    cli(
      '/usr/bin/plutil',
      '-convert',
      'json',
      '-o',
      '-',
      join(ios, 'Info.plist')
    )
  )
  assert.match(
    cli('/usr/bin/xcrun', 'vtool', '-show-build', join(ios, crmName)),
    /platform IOSSIMULATOR/
  )
  cli(
    '/usr/bin/ditto',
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
  {
    const source =
      driver || join(root, 'vx/tools/native/testing/duo/hinge_helper.m')
    assert.equal(
      hash(source),
      '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec'
    )
    copy(source, 'hinge_helper.m')
    copy(join(root, 'vx/tools/native/testing/duo/LICENSE'), 'hinge-LICENSE')
    copy(join(root, tools, 'duo.mjs'), 'duo.mjs')
  }
}
if (android) {
  checkAndroidReceipt(android)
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
const archive = packageInputs(workspace)
console.log('Lab archive', archive)
console.log('SHA-256', hash(archive))
