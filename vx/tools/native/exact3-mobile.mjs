import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { buildKit } from '../native-kit/exact3-lab.mjs'
import {
  releaseApps as apps,
  hash,
  manifest,
  verifyNativeModules
} from '../native-kit/exact3-payload.mjs'
import {
  checkControls,
  stageConnected,
  stageNotes
} from '../native-kit/exact3-stage.mjs'
import { cli, env, invoke, prepareAndroidTools } from '../native-kit/exact3.mjs'

const [product, target, mode] = process.argv.slice(2)
assert(target === 'ios' || target === 'android')
assert(
  (process.argv.length === 4 ||
    (process.argv.length === 5 &&
      (mode === '--hosted' ||
        (target === 'android' &&
          ['--compare', '--release-check'].includes(mode))))) &&
    (product === 'todos' ||
      product === 'notes' ||
      (product === 'crm' &&
        target === 'android' &&
        ['--release-check', '--compare'].includes(mode)))
)
const todos = product === 'todos'
const release = mode === '--compare' || mode === '--release-check'
const source = resolve(
  import.meta.dirname,
  '../../../apps',
  product + '-native/exact3',
  todos ? (release ? 'connected/native-account' : 'connected') : '.'
)
const root = mkdtempSync(join(tmpdir(), 'vx-exact3-' + target + '-'))
const dir = join(root, 'app')
try {
  const rehearsal = release
    ? await import('../release/android-account.mjs')
    : undefined
  if (rehearsal) rehearsal.stageAndroidRelease(product, dir)
  else {
    const stage = todos ? stageConnected : stageNotes
    stage(dir, target)
  }
  const inputs = manifest(dir)
  if (target === 'android') prepareAndroidTools(root)
  const { result: check } = invoke(dir, 'check', 'check', target, '--strict')
  assert.equal(check.ok, true)
  assert.equal(check.errors, 0)
  assert.deepEqual(check.holes, [])
  const result =
    product === 'crm'
      ? undefined
      : invoke(dir, 'modules', 'module', 'inspect', target).result
  if (result) {
    assert.equal(result.target, target)
    verifyNativeModules(product, target, result.surface)
  }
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
  if (product !== 'crm') checkControls(source, dir, target, invoke)
  if (rehearsal) {
    const account = todos ? rehearsal.accountBinding(result.surface) : undefined
    const source = join(root, product)
    rehearsal.stageAndroidRelease(product, source)
    assert.deepEqual(manifest(source), inputs)
    if (product === 'crm') {
      const { verifyOfflineBuilder } =
        await import('../release/exact3-android-offline.mjs')
      verifyOfflineBuilder(env.EXACT_ROOT, apps[product].id)
    }
    if (mode === '--compare') {
      const { compareBuild } =
        await import('../release/exact3-android-build.mjs')
      compareBuild({ root, product, inputs, env, cli, account })
    } else {
      console.log(
        JSON.stringify({
          kind: 'android-release-preflight',
          product,
          account,
          files: inputs.length,
          inputs: hash(JSON.stringify(inputs)),
          compiled: false,
          distributable: false
        })
      )
    }
  }
  if (mode === '--hosted')
    buildKit({ root, product, target, inputs, env, invoke, cli })
} finally {
  rmSync(root, { recursive: true, force: true })
}
