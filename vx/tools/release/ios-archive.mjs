import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { stageAppleDeployment } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { env, invoke } from '../native/exact3.mjs'
import { exact, revision, workspace } from './exact3-mac-inputs.mjs'
import { apps, digest, hash, manifest } from './exact3-payload.mjs'
import { createBuildRoot, stageInputs } from './exact3-work.mjs'
import { rehearsalSettings, verifyWorkerPlans } from './ios-rehearsal.mjs'

const icon = join(workspace, 'apps/todos-native/assets/todos.png')
const worker = (root, ...args) =>
  JSON.parse(
    execFileSync(
      'python3',
      ['-I', '-B', join(import.meta.dirname, 'ios-worker.py'), root, ...args],
      { env, encoding: 'utf8' }
    )
  )

const preflight = root => {
  const source = join(root, 'source')
  stageAppleDeployment(source, 'ios', rehearsalSettings)
  const inputs = stageInputs(source)
  // vx-bot/NOTE: Keep Exact reports and caches out of the release inventory.
  const probe = join(root, 'probe')
  cpSync(source, probe, { recursive: true })
  const { result: check } = invoke(probe, 'check', 'check', 'ios')
  assert(check.ok && check.errors === 0 && check.holes.length === 0)
  const plan = (...flags) =>
    invoke(
      probe,
      flags[0].slice(2),
      'build',
      'ios',
      '--sdk',
      'device',
      '--plan',
      ...flags
    ).result
  const device = plan('--unsigned')
  const direct = plan('--release', '--version', '1.0.0', '--build-number', '1')
  verifyWorkerPlans(device, direct)
  const privacy = join(root, 'PrivacyInfo.xcprivacy')
  writeFileSync(privacy, direct.privacy_manifest, { flag: 'wx' })
  writeFileSync(join(root, 'entitlements.plist'), direct.entitlements, {
    flag: 'wx'
  })
  const result = worker(root, icon)
  assert.equal(result.id, apps.todos.id)
  assert.equal(result.name, 'Connected Todos')
  assert.match(result.source, /^[0-9a-f]{64}$/)
  assert.deepEqual(manifest(source), inputs)
  return {
    source: result.source,
    inputs: hash(JSON.stringify(inputs)),
    icon: digest(icon),
    privacy: digest(privacy),
    plan: direct.plan_digest
  }
}

assert.deepEqual(process.argv.slice(2), ['preflight'])
assert.equal(process.platform, 'darwin')
const compiler = revision(exact)
const root = createBuildRoot('todos')
try {
  const inputs = preflight(root)
  assert.equal(revision(exact), compiler)
  console.log(
    JSON.stringify({
      kind: 'ios-worker-preflight',
      compiler,
      inputs,
      direct: 'blocked',
      compiled: false,
      distributable: false
    })
  )
} finally {
  rmSync(root, { recursive: true, force: true })
}
