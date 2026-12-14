import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { deviceBuild } from './device-policy.mjs'
import { hash, home, json } from './previews.mjs'
import { checkSwitches } from './switches.mjs'

const {
  VX_DEVICE_UDID: device,
  VX_DEVICE_FAMILY: family,
  VX_SIGNED_OUTPUT: kit
} = process.env
assert.equal(process.platform, 'darwin')
assert(
  !process.env.GITHUB_ACTIONS,
  'Run on the Mac connected to the selected device'
)
assert(
  /^(?:[a-f0-9]{8}-[a-f0-9]{16}|[a-f0-9]{40})$/i.test(device),
  'Set VX_DEVICE_UDID to one registered device'
)
assert(
  ['iphone', 'ipad'].includes(family),
  'Set VX_DEVICE_FAMILY to iphone or ipad'
)
assert(
  kit && isAbsolute(kit),
  'Set VX_SIGNED_OUTPUT to the private signed kit directory'
)
const build = json(join(kit, 'build.json'))
const read = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const commit = read('git', 'rev-parse', 'HEAD')
deviceBuild(build, commit)
const app = join(kit, 'NativeGo.app')
assert(
  existsSync(join(app, 'embedded.mobileprovision')),
  'Missing development profile'
)
read('codesign', '--verify', '--deep', '--strict', app)
const field = key =>
  read('plutil', '-extract', key, 'raw', join(app, 'Info.plist'))
assert.equal(field('VXRevision'), commit)
assert.equal(field('CFBundleIdentifier'), build.bundle)
assert.equal(field('DTPlatformName'), 'iphoneos')
const binarySHA256 = hash(readFileSync(join(app, 'NativeGo')))
const run = randomUUID()
const control = (group, action, ...args) =>
  spawnSync(
    'xcrun',
    [
      'devicectl',
      'device',
      group,
      action,
      '--timeout',
      '15',
      '--quiet',
      ...args
    ],
    { stdio: 'ignore', timeout: 20000 }
  ).status === 0
const destination = join(home, 'dist', 'device-checks')
const scratch = mkdtempSync(join(tmpdir(), 'vx-switch-'))
const path = join(scratch, 'switch.json')
try {
  assert(
    control(
      'process',
      'launch',
      '--device',
      device,
      '--environment-variables',
      JSON.stringify({ VX_GO_SWITCH_RUN: run }),
      build.bundle
    ),
    'Launch failed. Check the selected device, its trust and the installed development build.'
  )
  console.log(
    'On the selected device, leave pairing off. Add a todo, complete, reopen and delete it. Leave another task in Todos. Switch to Inventory, ship and receive one item, then return to Todos. Check for an empty list.'
  )
  const until = Date.now() + 180000
  let result
  while (Date.now() < until) {
    await delay(2500)
    rmSync(path, { force: true })
    if (
      !control(
        'copy',
        'from',
        '--device',
        device,
        '--domain-type',
        'appDataContainer',
        '--domain-identifier',
        build.bundle,
        '--source',
        'Library/Caches/native-go-switch.json',
        '--destination',
        path
      ) ||
      !existsSync(path)
    )
      continue
    const candidate = json(path)
    if (candidate.run !== run) continue
    assert.equal(candidate.family, family, 'Unexpected device family')
    if (candidate.events.length < 3) continue
    result = checkSwitches(candidate, { run, family, commit, binarySHA256 })
    break
  }
  assert(
    result,
    'No complete switch report for this launch. Close Native Go before retrying and check developer access.'
  )
  mkdirSync(destination, { recursive: true })
  const file = join(destination, family + '-' + run + '.json')
  writeFileSync(
    file,
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        scope: 'bundled-session-switches',
        ...result
      },
      null,
      2
    ) + '\n',
    { mode: 0o600, flag: 'wx' }
  )
  console.log(
    'Three bundled sessions verified in one process. Confirm the UI and empty state manually. Live edits require a separate check.',
    file
  )
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
