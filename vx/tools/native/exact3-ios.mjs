import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { apps, verifyAppleModules } from '../release/exact3-payload.mjs'
import { checkControls, stageConnected, stageNotes } from './exact3-stage.mjs'
import { invoke } from './exact3.mjs'

const product = process.argv[2]
assert(
  process.argv.length === 3 && (product === 'todos' || product === 'notes')
)
const todos = product === 'todos'
const source = resolve(
  import.meta.dirname,
  '../../../apps',
  product + '-native/exact3',
  todos ? 'connected' : '.'
)
const dir = mkdtempSync(join(tmpdir(), 'vx-exact3-ios-'))
try {
  const stage = todos ? stageConnected : stageNotes
  stage(dir, 'ios')
  const { result: check } = invoke(dir, 'check', 'check', 'ios', '--strict')
  assert.equal(check.ok, true)
  assert.equal(check.errors, 0)
  assert.deepEqual(check.holes, [])
  const { result } = invoke(dir, 'modules', 'module', 'inspect', 'ios')
  assert.equal(result.target, 'ios')
  verifyAppleModules(product, 'ios', result.surface)
  // vx-bot/NOTE: Parse the real Apple provider. Only a hosted build can verify the generated Swift bindings and link the app.
  const swift = todos
    ? 'todo-store/apple/TodoStore.swift'
    : 'notebook/apple/Notebook.swift'
  execFileSync(
    'xcrun',
    [
      '--sdk',
      'iphonesimulator',
      'swiftc',
      '-frontend',
      '-parse',
      '-target',
      'arm64-apple-ios17.0-simulator',
      join(dir, 'modules', swift)
    ],
    { stdio: 'inherit' }
  )
  console.log(
    'PASS',
    product,
    'iOS strict check, Swift syntax and',
    apps[product].operations.length,
    'operations'
  )
  checkControls(source, dir, 'ios', invoke)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
