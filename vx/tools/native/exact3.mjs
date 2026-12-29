import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { delimiter, join, resolve } from 'node:path'

const workspace = resolve(import.meta.dirname, '../../..')
const revision = 'c4ad19469dad4a860ec2389223e894a86c683187'
const root = realpathSync(process.env.EXACT3 || resolve(workspace, '../exact3'))
const actual = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {
  encoding: 'utf8'
}).trim()
assert.equal(
  actual,
  revision,
  'Use the Exact 3 revision from the migration handbook'
)
export const cli = join(root, 'target/debug/exact')
const tools = join(root, 'target/ts-tools')
export const env = {
  ...process.env,
  EXACT_ROOT: root,
  EXACT_FEEDBACK: '0',
  PATH: [
    join(root, 'target/debug'),
    join(root, 'target/tools/node_modules/@oven/bun-darwin-aarch64/bin'),
    process.env.PATH
  ].join(delimiter)
}
if (!env.EXACT_TS_TOOLS_DIR && existsSync(tools)) env.EXACT_TS_TOOLS_DIR = tools
// vx-bot/NOTE: A refused session can report zero failures and exit successfully. Require exercised cases.
export const invoke = (dir, label, ...args) => {
  const file = join(dir, label + '.json')
  const result = spawnSync(cli, [...args, '--json'], {
    cwd: args[0] === 'migrate' ? root : dir,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  })
  if (result.error) throw result.error
  writeFileSync(file, result.stdout)
  if (result.status !== 0)
    throw new Error(label + ' failed: ' + result.stdout.slice(-3000))
  const report = JSON.parse(result.stdout)
  assert.equal(report.verdict, 'pass', file)
  assert.deepEqual(report.findings, [], file)
  return { file, result: report.result }
}

export const prepareAndroidTools = root => {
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
