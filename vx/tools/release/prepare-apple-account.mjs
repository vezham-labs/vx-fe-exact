import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, sep } from 'node:path'

import {
  appleInfo,
  stageAppleDeployment
} from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { hash, manifest } from '../native-kit/exact3-payload.mjs'
import { env, invoke } from '../native-kit/exact3.mjs'
import { readPublicConfig, verifyApplePlan } from './apple-account.mjs'
import { revision, workspace } from './exact3-mac-inputs.mjs'

const [, , mode] = process.argv
assert(
  process.argv.length === 3 && ['ios', 'ios-release', 'macos'].includes(mode)
)
const ios = mode.startsWith('ios')
const target = ios ? 'ios' : 'macos'
const release = mode !== 'ios'
const config = process.env.VX_TODOS_APPLE_CONFIG
const destination = process.env.VX_TODOS_APPLE_OUTPUT
assert(
  destination && isAbsolute(destination) && !existsSync(destination),
  'Use a new absolute VX_TODOS_APPLE_OUTPUT directory'
)
const parent = realpathSync(dirname(destination))
const outside = repo => parent !== repo && !parent.startsWith(repo + sep)
assert(
  outside(workspace) && outside(env.EXACT_ROOT),
  'Keep staged outputs outside the frontend and Exact checkouts'
)
const settings = readPublicConfig(config)
const info = appleInfo(settings)
const commit = revision(workspace)
const exact = revision(env.EXACT_ROOT)
const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-apple-account-')))
const source = join(root, 'source')
try {
  stageAppleDeployment(source, target, settings)
  const inputs = manifest(source)
  const args = ios ? ['--sdk', 'device'] : ['--unsigned']
  if (release)
    args.push('--release', '--version', '1.0.0', '--build-number', '1')
  const { result: plan } = invoke(
    source,
    'plan',
    'build',
    target,
    '--plan',
    ...args
  )
  verifyApplePlan(plan, settings, target, release)
  if (ios) {
    const grants = JSON.parse(
      execFileSync('plutil', ['-convert', 'json', '-o', '-', '-'], {
        input: plan.entitlements,
        encoding: 'utf8'
      })
    )
    assert.deepEqual(grants['keychain-access-groups'], [
      '$(AppIdentifierPrefix)app.vezham.todos.exact3.connected'
    ])
    if (release) assert.equal(grants['get-task-allow'] ?? false, false)
  }
  const { result: check } = invoke(source, 'compiler', 'check', target)
  assert(check.ok && check.errors === 0 && check.holes.length === 0)
  assert.equal(revision(workspace), commit)
  assert.equal(revision(env.EXACT_ROOT), exact)
  mkdirSync(destination, { mode: 0o700 })
  const staged = join(destination, 'source')
  // vx-bot/NOTE: Publish only reviewed source files. Exact writes reports and compiler caches inside its working directory.
  for (const { file } of inputs) {
    const path = join(staged, file)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    cpSync(join(source, file), path, { errorOnExist: true, force: false })
  }
  assert.deepEqual(manifest(staged), inputs)
  const proof = {
    kind: 'standalone-apple-source',
    target,
    flavor: plan.flavor,
    distributable: false,
    commit,
    exact,
    info,
    inputs,
    sourceSha256: hash(JSON.stringify(inputs))
  }
  writeFileSync(
    join(destination, 'source.json'),
    JSON.stringify(proof, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 }
  )
  console.log(
    'PASS prepared',
    target,
    plan.flavor,
    'source and build plan',
    proof.sourceSha256
  )
} finally {
  rmSync(root, { recursive: true, force: true })
}
