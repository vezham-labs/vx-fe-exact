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
  const workflow = host
    ? 'exact3-native-go' + (platform === 'ios' ? '-ios' : '') + '.yml'
    : 'exact3-mobile-lab.yml'
  return [
    'workflow',
    'run',
    workflow,
    '--repo',
    repo,
    '--ref',
    'timeline',
    '-f',
    'commit=' + commit,
    ...(host ? [] : ['-f', 'product=' + project, '-f', 'target=' + platform])
  ]
}

if (import.meta.main) {
  const [project, platform] = process.argv.slice(2)
  assert.equal(process.argv.length, 4)
  const read = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd: workspace, encoding: 'utf8' }).trim()
  const commit = read('git', 'rev-parse', 'HEAD')
  const args = dispatch(project, platform, commit)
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
  execFileSync('gh', args, { cwd: workspace, stdio: 'inherit' })
}
