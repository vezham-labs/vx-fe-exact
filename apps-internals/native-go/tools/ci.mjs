import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const destination = process.argv[2] ?? 'simulator'
assert(['simulator', 'device'].includes(destination))
const repo = 'vezham-labs/vx-fe-exact'
const read = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const commit = read('git', 'rev-parse', 'HEAD')
assert.equal(
  read('git', 'status', '--porcelain'),
  '',
  'Commit Native Go before dispatch'
)
assert.equal(
  read(
    'gh',
    'api',
    'repos/' + repo + '/branches/timeline',
    '--jq',
    '.commit.sha'
  ),
  commit,
  'Publish this revision on timeline first'
)
execFileSync(
  'gh',
  [
    'workflow',
    'run',
    'native-go.yml',
    '--repo',
    repo,
    '--ref',
    'timeline',
    '-f',
    'commit=' + commit,
    '-f',
    'destination=' + destination
  ],
  { stdio: 'inherit' }
)
