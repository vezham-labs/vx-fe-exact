import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { delimiter, join, resolve } from 'node:path'

import { probeMac } from './probe-mac.mjs'

const source = import.meta.dirname
const project = resolve(source, '..')
const workspace = resolve(project, '../..')
const revision = 'c4ad19469dad4a860ec2389223e894a86c683187'
const target = process.argv[2]
assert(
  ['audit', 'web', 'macos', 'connected-web', 'connected-macos'].includes(
    target
  ),
  'Expected a supported Exact 3 test target'
)
const root = realpathSync(process.env.EXACT3 || resolve(workspace, '../exact3'))
const actual = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {
  encoding: 'utf8'
}).trim()
assert.equal(
  actual,
  revision,
  'Use the Exact 3 revision from the migration handbook'
)
const cli = join(root, 'target/debug/exact')
const tools = join(root, 'target/ts-tools')
const env = {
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
const invoke = (dir, label, ...args) => {
  const file = join(dir, label + '.json')
  const result = spawnSync(cli, [...args, '--json'], {
    cwd: target === 'audit' ? root : dir,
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

if (target.startsWith('connected-')) {
  const { connected } = await import('./connected/run.mjs')
  await connected({ target, cli, env, invoke })
} else if (target === 'audit') {
  // vx-bot/NOTE: Scan only the original manifests and views. Never rewrite a source or include the pilot in the inventory.
  for (const name of [
    'apps/todos-native',
    'apps/todos-native/connected',
    'apps/notes-native',
    'apps/reminders-native',
    'apps/reminders-native/connected',
    'apps-internals/native-go'
  ]) {
    const dir = join(project, 'target/exact3/audit', name.replaceAll('/', '-'))
    mkdirSync(dir, { recursive: true })
    for (const file of ['app.contract', 'app.json']) {
      copyFileSync(join(workspace, name, file), join(dir, file))
    }
    console.log('Inspecting', name)
    const { result } = invoke(dir, 'migration', 'migrate', dir, '--from-exact2')
    assert.equal(result.from_exact2, true)
    const entry = result.checklist.find(line =>
      line.startsWith('app.contract:')
    )
    assert.match(entry ?? '', /^app\.contract: ready for /, dir)
    console.log(entry)
  }
} else {
  // vx-bot/NOTE: The Exact 3 compiler requires relative app-owned imports. Stage the same reducer as the React product.
  const dir = join(project, 'target/exact3', target)
  mkdirSync(dir, { recursive: true })
  for (const file of ['app.contract', 'app.json', 'app.test.contract']) {
    copyFileSync(join(source, file), join(dir, file))
  }
  const adapter = readFileSync(join(source, 'app.ts'), 'utf8')
  assert.equal(adapter.split('@vx/todos').length, 2)
  writeFileSync(
    join(dir, 'app.ts'),
    adapter.replace('@vx/todos', './todo-core')
  )
  copyFileSync(
    join(workspace, 'packages/vx/products/todos/src/index.ts'),
    join(dir, 'todo-core.ts')
  )
  const suite = 'app.test.contract'
  const cases = Array.from(
    readFileSync(join(dir, suite), 'utf8').matchAll(/^test "([^"]+)"/gm),
    item => item[1]
  )
  assert(cases.length > 0)
  const verify = (label, ...args) => {
    const { file, result } = invoke(dir, label, ...args)
    if (args[0] === 'check') {
      assert.equal(result.ok, true, file)
      console.log('PASS', target, 'check')
      return
    }
    const { tests } = result
    assert.deepEqual(
      tests.map(row => row.name),
      cases,
      file
    )
    for (const test of tests) {
      assert.deepEqual(test.failures, [], file)
      assert(test.checkpoint && test.inputs.length > 1, file)
      if (label === 'engine') assert(test.carrier_asks > 0, file)
      console.log('PASS', target, label, test.name)
    }
  }
  verify('check', 'check', target)
  verify('engine', 'test', suite, '--target', target)
  if (target === 'web') {
    verify('browser', 'test', 'web', suite)
  } else {
    invoke(dir, 'build', 'build', 'macos')
    probeMac(dir)
  }
}
