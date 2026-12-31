import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { exact } from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import { buildSimulator } from './ios-build.mjs'

const workspace = resolve(import.meta.dirname, '../../../..')
const root = env.EXACT_ROOT
const {
  VX_COMMIT: commit,
  GITHUB_RUN_ID: runId,
  GITHUB_RUN_ATTEMPT: attempt
} = env
assert.equal(process.platform, 'darwin')
// vx-bot/NOTE: The host runs Node and Rust tools. Both outputs must still target arm64 Simulator.
assert(['arm64', 'x64'].includes(env.VX_IOS_HOST_ARCH))
assert.equal(process.arch, env.VX_IOS_HOST_ARCH)
assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted')
console.log(
  'Native Go compiler architecture',
  process.arch,
  'target aarch64-apple-ios-sim'
)
assert.equal(env.GITHUB_ACTIONS, 'true')
assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
assert.equal(env.GITHUB_REPOSITORY, 'vezham-labs/vx-fe-exact')
assert.equal(env.GITHUB_REF, 'refs/heads/timeline')
assert.equal(env.VX_TARGET, 'ios')
assert.equal(env.GITHUB_SHA, commit)
assert.match(commit, /^[a-f0-9]{40}$/)
for (const id of [runId, attempt]) assert.match(id, /^[1-9]\d*$/)
assert.equal(realpathSync(root), join(env.GITHUB_WORKSPACE, 'exact3'))
assert.equal(realpathSync(workspace), join(env.GITHUB_WORKSPACE, 'frontend'))
const options = {
  cwd: root,
  env,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit']
}
for (const [dir, sha] of [
  [workspace, commit],
  [root, exact]
]) {
  assert.equal(
    execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], options).trim(),
    sha
  )
  assert.equal(
    execFileSync(
      'git',
      ['-C', dir, 'status', '--porcelain', '--untracked-files=no'],
      options
    ),
    ''
  )
}
buildSimulator(env.RUNNER_TEMP, { commit, runId, attempt })
