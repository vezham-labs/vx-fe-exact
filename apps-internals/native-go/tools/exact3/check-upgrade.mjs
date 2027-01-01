import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { revision } from '../../../../vx/tools/native-kit/exact3-runtime.mjs'
import { patchAndroid } from './android-overlay.mjs'
import { iosEdits } from './ios-overlay.mjs'
import { overlay } from './overlay.mjs'

const android = 'android/hybrid/app/src/main/java/exact/android/'
const hooks = [
  [
    'macos',
    [
      'host/macos/swift/ControlServer.swift',
      'host/macos/swift/SessionView.swift',
      'host/macos/src/select.rs'
    ],
    overlay
  ],
  [
    'ios',
    [
      'apple/swift/App.swift',
      'apple/swift/Applier.swift',
      'apple/swift/IbexCarrier.swift',
      'apple/tool/src/build/prebuilt.rs'
    ],
    root => iosEdits(join(root, 'apple'))
  ],
  [
    'android',
    [
      'android/hybrid/build.sh',
      android + 'DeliveryStub.kt',
      android + 'ibex/ExactIbexBoot.kt',
      android + 'ExactActivity.kt'
    ],
    root => patchAndroid(join(root, 'android/hybrid'))
  ]
]

// vx-bot/NOTE: Check the actual source transforms on immutable Git blobs. No SDK script runs here.
export const checkUpgrade = (folder, expected) => {
  assert.match(expected, /^[a-f0-9]{40}$/)
  const git = (...args) =>
    execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8' })
  assert.equal(
    git('rev-parse', 'HEAD').trim(),
    expected,
    'Check the selected Exact commit'
  )
  assert.equal(
    git('status', '--porcelain', '--untracked-files=no'),
    '',
    'Tracked Exact files changed'
  )
  const root = mkdtempSync(join(tmpdir(), 'vx-exact-hooks-'))
  const errors = []
  try {
    for (const [platform, paths, check] of hooks) {
      try {
        for (const path of paths) {
          const copy = join(root, path)
          mkdirSync(dirname(copy), { recursive: true })
          writeFileSync(copy, git('show', expected + ':' + path), {
            flag: 'wx'
          })
        }
        check(root)
      } catch (error) {
        errors.push(platform + ' ' + error.message.split('\n')[0])
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
  if (errors.length) throw Error(errors.join('\n'))
  return {
    engine: expected,
    platforms: hooks.map(([name]) => name),
    check: 'source edits only'
  }
}
if (import.meta.main) {
  const dir =
    process.env.EXACT3 || resolve(import.meta.dirname, '../../../../../exact3')
  console.log(
    JSON.stringify(checkUpgrade(dir, process.env.VX_CANDIDATE || revision))
  )
}
