import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { buildKit } from '../release/exact3-lab.mjs'
import {
  apps,
  manifest,
  verifyNativeModules
} from '../release/exact3-payload.mjs'
import { checkControls, stageConnected, stageNotes } from './exact3-stage.mjs'
import { cli, env, invoke } from './exact3.mjs'

const [product, target, mode] = process.argv.slice(2)
assert(target === 'ios' || target === 'android')
assert(
  (process.argv.length === 4 ||
    (process.argv.length === 5 &&
      (mode === '--hosted' ||
        (target === 'android' && mode === '--compare')))) &&
    (product === 'todos' || product === 'notes')
)
const todos = product === 'todos'
const source = resolve(
  import.meta.dirname,
  '../../../apps',
  product + '-native/exact3',
  todos ? 'connected' : '.'
)
const root = mkdtempSync(join(tmpdir(), 'vx-exact3-' + target + '-'))
const dir = join(root, 'app')
try {
  const stage = todos ? stageConnected : stageNotes
  stage(dir, target)
  const inputs = manifest(dir)
  if (target === 'android') {
    // vx-bot/NOTE: Android looks for the driver under bin even if the pinned CLI already places it on PATH. Only link private tool paths.
    const tools = env.EXACT_TS_TOOLS_DIR
    assert(tools, 'Set EXACT_TS_TOOLS_DIR to the pinned TypeScript tools')
    const overlay = join(root, 'ts-tools')
    mkdirSync(join(overlay, 'bin'), { recursive: true })
    for (const name of ['bin/esbuild', 'lib']) {
      symlinkSync(realpathSync(join(tools, name)), join(overlay, name))
    }
    symlinkSync(
      realpathSync(join(env.EXACT_ROOT, 'target/debug/exact-ts-build')),
      join(overlay, 'bin/exact-ts-build')
    )
    env.EXACT_TS_TOOLS_DIR = overlay
  }
  const { result: check } = invoke(dir, 'check', 'check', target, '--strict')
  assert.equal(check.ok, true)
  assert.equal(check.errors, 0)
  assert.deepEqual(check.holes, [])
  const { result } = invoke(dir, 'modules', 'module', 'inspect', target)
  assert.equal(result.target, target)
  verifyNativeModules(product, target, result.surface)
  if (target === 'ios') {
    // vx-bot/NOTE: This fast check parses Swift. The Apple provider target links the bindings and the hosted job builds the app.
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
  }
  console.log(
    'PASS',
    product,
    target,
    'strict check and',
    apps[product].operations.length,
    'operations'
  )
  checkControls(source, dir, target, invoke)
  if (mode === '--compare') {
    const { compareBuild } = await import('../release/exact3-android-build.mjs')
    compareBuild({ root, product, inputs, env, cli })
  }
  if (mode === '--hosted')
    buildKit({ root, product, target, inputs, env, invoke, cli })
} finally {
  rmSync(root, { recursive: true, force: true })
}
