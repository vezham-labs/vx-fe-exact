import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { cli, env } from '../../../../vx/tools/native/exact3.mjs'
import { patchAndroid } from './android-overlay.mjs'
import { edit, sources, stage } from './source.mjs'

const workspace = resolve(import.meta.dirname, '../../../..')
const root = env.EXACT_ROOT
const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    cwd: root,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  }).trim()
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const bundle = 'app.vezham.native.go.exact3'
const engine = run('git', 'rev-parse', 'HEAD')
const host = join(root, 'android/hybrid')

export const androidSources = project => {
  const files = sources(project)
  const config = JSON.parse(files['app.json'])
  assert.equal(config.app.id, bundle)
  config.host = { android: { applicationId: bundle, minSdkVersion: 31 } }
  return { ...files, 'app.json': JSON.stringify(config) }
}

const overlayTools = dir => {
  const tools = join(dir, 'tools')
  mkdirSync(join(tools, 'bin'), { recursive: true })
  for (const name of ['lib', 'bin/esbuild'])
    symlinkSync(
      realpathSync(join(env.EXACT_TS_TOOLS_DIR, name)),
      join(tools, name)
    )
  symlinkSync(
    realpathSync(join(root, 'target/debug/exact-ts-build')),
    join(tools, 'bin/exact-ts-build')
  )
  env.EXACT_TS_TOOLS_DIR = tools
}

const compile = (base, name, project, files) => {
  const dir = join(base, name)
  stage(dir, files)
  const out = join(base, name + '-assets')
  mkdirSync(out)
  const tool = (name, ...args) => run(cli, '--android-tool', name, ...args)
  const plan = join(out, 'app.plan'),
    ibc = join(out, 'app.ibc')
  const report = tool(
    'contract',
    'build',
    join(dir, 'app.contract'),
    '--target',
    'android',
    '-o',
    plan,
    '--json'
  )
  assert.deepEqual(JSON.parse(report), [])
  assert.equal(tool('exact-android-tool', 'event-streams', plan, dir), '')
  assert.equal(
    tool('exact-android-tool', 'ibex-features', ibc, dir),
    'app_http=0\napp_upload=0\napp_download=0\napp_secrets=0'
  )
  const surface = tool(
    'exact-android-tool',
    'stage-native-views',
    plan,
    dir,
    join(out, 'providers'),
    ibc
  )
  assert.match(surface, /^staged_native_views=0$/m)
  assert.match(surface, /^min_sdk=31$/m)
  const bytes = (path, header) => {
    const buf = readFileSync(path)
    assert.equal(buf.toString('ascii', 0, 4), header)
    assert(buf.length >= 32 && buf.length <= 32768)
    return buf.toString('base64')
  }
  const data = {
    version: 3,
    engine,
    target: 'aarch64-linux-android',
    project,
    plan: bytes(plan, 'EXPL'),
    ibc: bytes(ibc, 'IBC0')
  }
  assert(Buffer.byteLength(JSON.stringify(data)) <= 48000)
  return data
}

const pilotSources = () => {
  const initial = androidSources('todos')
  const renamed = {
    ...initial,
    'app.contract': edit(
      initial['app.contract'],
      'text "My tasks"',
      'text "Review tasks"'
    )
  }
  const team = {
    ...renamed,
    'todo-core.ts': edit(
      initial['todo-core.ts'],
      "case 'add': {\n      const title = action.title.trim()",
      "case 'add': {\n      const title = 'Team ' + action.title.trim()"
    )
  }
  return {
    todos: initial,
    contract: renamed,
    logic: team,
    notes: androidSources('notes')
  }
}

const pilots = dir => {
  const {
    todos: initial,
    contract: renamed,
    logic: team,
    notes: library
  } = pilotSources()
  const todos = compile(dir, 'todos', 'todos', initial)
  const contract = compile(dir, 'contract', 'todos', renamed)
  const logic = compile(dir, 'logic', 'todos', team)
  const notes = compile(dir, 'notes', 'notes', library)
  assert.notEqual(todos.plan, contract.plan)
  assert.equal(todos.ibc, contract.ibc)
  assert.notEqual(contract.ibc, logic.ibc)
  console.log(
    'PASS Android preview plans, Contract edit, shared TypeScript edit and isolated Notes'
  )
  return { todos, contract, logic, notes }
}

const hosted = dir => {
  const {
    GITHUB_RUN_ID: runId,
    GITHUB_RUN_ATTEMPT: attempt,
    VX_COMMIT: commit
  } = env
  assert.equal(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.equal(env.GITHUB_REPOSITORY, 'vezham-labs/vx-fe-exact')
  assert.equal(env.GITHUB_REF, 'refs/heads/timeline')
  assert.equal(env.VX_TARGET, 'android')
  assert.match(runId, /^[1-9]\d*$/)
  assert.match(attempt, /^[1-9]\d*$/)
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.equal(env.GITHUB_SHA, commit)
  assert.equal(run('git', '-C', workspace, 'rev-parse', 'HEAD'), commit)
  assert.equal(run('git', 'status', '--porcelain', '--untracked-files=no'), '')
  assert.equal(
    run(
      'git',
      '-C',
      workspace,
      'status',
      '--porcelain',
      '--untracked-files=no'
    ),
    ''
  )
  assert.equal(realpathSync(root), join(env.GITHUB_WORKSPACE, 'exact3'))
  // vx-bot/NOTE: Only the temporary upstream checkout on GitHub receives the overlay.
  patchAndroid(host)
  const out = join(env.RUNNER_TEMP, 'exact3-kit')
  mkdirSync(out)
  const apk = join(out, 'native-go.apk')
  const args = [
    'android/hybrid/build.sh',
    join(dir, 'notes'),
    '--out',
    apk,
    '--profile',
    'host-dev',
    '--core',
    '--steps',
    '--all-features'
  ]
  execFileSync('sh', args, {
    cwd: root,
    env: { ...env, EXACT_ANDROID_TOOLS: cli },
    stdio: 'inherit'
  })
  run('apksigner', 'verify', '--verbose', apk)
  const xml = run('apkanalyzer', 'manifest', 'print', apk)
  const badge = run('aapt2', 'dump', 'badging', apk)
  assert.equal(badge.match(/^package: name='([^']+)'/m)?.[1], bundle)
  assert.match(badge, /^(?:minSdkVersion|sdkVersion):\s*'31'\s*$/m)
  assert.match(badge, /^targetSdkVersion:\s*'36'\s*$/m)
  assert.match(badge, /^native-code:\s*'arm64-v8a'\s*$/m)
  assert.doesNotMatch(
    xml,
    /android:(?:debuggable|usesCleartextTraffic)="true"|<(?:provider|receiver|service|instrumentation)\b/
  )
  const names = run('unzip', '-Z1', apk).split('\n')
  assert.equal(new Set(names).size, names.length)
  for (const name of [
    'assets/app.plan',
    'assets/app.ibc',
    'classes.dex',
    'lib/arm64-v8a/libexact_android.so'
  ])
    assert(names.includes(name))
  for (const name of ['app.plan', 'app.ibc'])
    assert.deepEqual(
      execFileSync('unzip', ['-p', apk, 'assets/' + name]),
      readFileSync(join(dir, 'notes-assets', name))
    )
  const sha256 = digest(readFileSync(apk))
  const receipt =
    JSON.stringify({
      format: 1,
      bundle,
      engine,
      target: 'aarch64-linux-android',
      commit,
      runId,
      attempt,
      sha256
    }) + '\n'
  writeFileSync(join(out, 'build.json'), receipt, { flag: 'wx' })
  console.log(
    'Native Go Android emulator APK',
    sha256,
    'receipt',
    digest(receipt)
  )
}

const args = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), 'vx-go-android-'))
try {
  overlayTools(dir)
  if (args.length === 1 && args[0] === '--serve') {
    const { serveAndroid } = await import('./android-link.mjs')
    await serveAndroid(env, (edit, index) =>
      compile(
        dir,
        'step-' + index,
        edit === 'notes' ? 'notes' : 'todos',
        pilotSources()[edit]
      )
    )
  } else {
    const data = pilots(dir)
    if (args.length === 1 && args[0] === '--hosted') hosted(dir)
    else {
      const copy = join(dir, 'hybrid')
      cpSync(host, copy, { recursive: true })
      patchAndroid(copy)
      assert.throws(() => patchAndroid(copy), /EEXIST/)
      if (args.length === 2 && args[0] === '--fixtures')
        writeFileSync(args[1], JSON.stringify(data), {
          mode: 0o600,
          flag: 'wx'
        })
      else assert.deepEqual(args, [])
      console.log(
        'PASS Applied Android overlay in a scratch directory without an SDK or APK build'
      )
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
