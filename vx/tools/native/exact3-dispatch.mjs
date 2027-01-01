import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const workspace = resolve(import.meta.dirname, '../../..')
const repo = 'vezham-labs/vx-fe-exact'

export const dispatch = (project, platform, commit) => {
  assert(['ios', 'android'].includes(platform))
  assert(['native-go', 'todos', 'notes'].includes(project))
  assert.match(commit, /^[a-f0-9]{40}$/)
  const host = project === 'native-go'
  if (platform === 'ios') {
    // vx-bot/NOTE: The manual ConnectedTodos workflow must bind the reviewed SHA.
    return {
      provider: 'xcode-cloud',
      status: 'manual-start-required',
      project: 'ConnectedTodos',
      branch: 'timeline',
      workflow: host
        ? 'Vezham Native Go unsigned upgrade'
        : 'Exact 3 private native recovery',
      environment: {
        VX_REVIEWED_COMMIT: commit,
        [host ? 'VX_XCODE_NATIVE_GO' : 'VX_XCODE_RECOVERY']: '1'
      },
      unset: [
        'VX_XCODE_INCLUDE_IOS',
        host ? 'VX_XCODE_RECOVERY' : 'VX_XCODE_NATIVE_GO'
      ]
    }
  }
  return {
    provider: 'github',
    args: [
      'workflow',
      'run',
      host ? 'exact3-native-go.yml' : 'exact3-mobile-lab.yml',
      '--repo',
      repo,
      '--ref',
      'timeline',
      '-f',
      'commit=' + commit,
      ...(host ? [] : ['-f', 'product=' + project, '-f', 'target=android'])
    ]
  }
}

if (import.meta.main) {
  const [project, platform] = process.argv.slice(2)
  assert.equal(process.argv.length, 4)
  const read = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd: workspace, encoding: 'utf8' }).trim()
  const commit = read('git', 'rev-parse', 'HEAD')
  const plan = dispatch(project, platform, commit)
  assert.equal(
    read('git', 'status', '--porcelain'),
    '',
    'Commit the reviewed sources before requesting a lab build'
  )
  assert.equal(
    read(
      'gh',
      'api',
      'repos/' + repo + '/git/ref/heads/timeline',
      '--jq',
      '.object.sha'
    ),
    commit,
    'Publish this revision to timeline before building'
  )
  if (plan.provider === 'xcode-cloud') {
    console.error(
      'Start this build manually in Xcode Cloud. No build was submitted.'
    )
    console.error(JSON.stringify(plan, null, 2))
    process.exitCode = 1
  } else execFileSync('gh', plan.args, { cwd: workspace, stdio: 'inherit' })
}
