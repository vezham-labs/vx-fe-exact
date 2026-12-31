import assert from 'node:assert/strict'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { stageAppleAccount } from '../../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { checkControls } from '../../native-kit/exact3-stage.mjs'
import { invoke } from '../../native-kit/exact3.mjs'
import { exerciseWindow } from './apple-window.mjs'

const source = resolve(
  import.meta.dirname,
  '../../../../apps/todos-native/exact3/connected/native-account'
)
const check = (folder, target) => {
  const root = stageAppleAccount(folder, target)
  const settings = JSON.parse(readFileSync(join(folder, 'app.json'), 'utf8'))
  assert.deepEqual(Object.keys(settings.host), [target])
  assert(!existsSync(join(folder, 'modules/todo-store/web')))
  const host = join(root, 'Host.swift')
  assert.deepEqual(readFileSync(host), readFileSync(join(source, 'Host.swift')))
  if (target === 'macos') {
    // vx-bot/NOTE: This fresh scope uses the test browser exclusively. Never package or distribute its binary.
    copyFileSync(join(import.meta.dirname, 'FixtureHost.swift'), host)
  }
  const { result } = invoke(folder, 'check', 'check', target)
  assert.equal(result.ok, true)
  assert.equal(result.errors, 0)
  assert.deepEqual(result.holes, [])
  console.log('PASS', target, 'standalone account check')
  checkControls(source, folder, target, invoke)
}

assert(
  process.env.TODO_API_BIN,
  'Set TODO_API_BIN to the local OAuth-enabled Go proof server'
)
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vx-account-screen-')))
try {
  const mac = join(dir, 'macos')
  check(mac, 'macos')
  const { result } = invoke(mac, 'build', 'build', 'macos')
  assert.equal(result.flavor, 'development')
  assert.equal(result.distributable, false)
  const bundle = join(mac, '.exact/build/macos/ConnectedTodos.app')
  assert.equal(realpathSync(result.bundle), bundle)
  await exerciseWindow(dir, bundle)
  check(join(dir, 'ios'), 'ios')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
