import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { env } from '../../../../vx/tools/native/exact3.mjs'
import { exact } from './android-probe.mjs'
import { artifactDigest, artifactTree, digest } from './ios-artifact.mjs'
import {
  iosId,
  observerId,
  observerProject,
  patchApple
} from './ios-overlay.mjs'
import { overlayTools } from './mobile.mjs'
import { pilotSources, stage } from './source.mjs'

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
const temp = mkdtempSync(join(env.RUNNER_TEMP, 'vx-ios-'))
const out = join(env.RUNNER_TEMP, 'exact3-kit')
const observer = join(temp, 'observer')
const buildObserver = () => {
  observerProject(join(workspace, 'vx/tools/native/ios-draft'), observer)
  execFileSync(
    '/usr/bin/xcodebuild',
    [
      'build-for-testing',
      '-scheme',
      'Observe',
      '-project',
      join(observer, 'Observe.xcodeproj'),
      '-destination',
      'generic/platform=iOS Simulator',
      '-configuration',
      'Release',
      '-derivedDataPath',
      join(temp, 'derived'),
      'ARCHS=arm64',
      'ONLY_ACTIVE_ARCH=YES'
    ],
    { ...options, stdio: 'inherit' }
  )
  const products = join(temp, 'derived/Build/Products')
  const specs = readdirSync(products).filter(name =>
    /^Observe_iphonesimulator[\d.]+-arm64\.xctestrun$/.test(name)
  )
  assert.equal(specs.length, 1)
  const runner = join(products, 'Release-iphonesimulator/Observe-Runner.app')
  assert.equal(plist(runner).CFBundleIdentifier, observerId + '.xctrunner')
  const plugin = join(runner, 'PlugIns/Observe.xctest/Observe')
  platform(runner, true)
  const clean = join(temp, 'Products')
  mkdirSync(join(clean, 'Release-iphonesimulator'), { recursive: true })
  for (const name of [specs[0], 'Release-iphonesimulator/Observe-Runner.app'])
    cpSync(join(products, name), join(clean, name), {
      recursive: true,
      force: false,
      errorOnExist: true
    })
  assert.equal(digest(join(clean, specs[0])), digest(join(products, specs[0])))
  assert.deepEqual(
    artifactTree(join(clean, 'Release-iphonesimulator/Observe-Runner.app')),
    artifactTree(runner)
  )
  return { observer: pack(clean, 'observer.zip'), plugin: digest(plugin) }
}
const plist = app =>
  JSON.parse(
    execFileSync(
      '/usr/bin/plutil',
      ['-convert', 'json', '-o', '-', join(app, 'Info.plist')],
      options
    )
  )
// vx-bot/NOTE: Only the two fixed executable names in the trusted build directories
// are passed to Xcode. Neither the test spec nor the app manifest can choose a tool path.
const platform = (cwd, observer) => {
  const name = observer ? './PlugIns/Observe.xctest/Observe' : './Hello'
  assert.equal(realpathSync(join(cwd, name)), join(realpathSync(cwd), name))
  const opts = { ...options, cwd }
  assert.equal(
    execFileSync('/usr/bin/xcrun', ['lipo', '-archs', name], opts).trim(),
    'arm64'
  )
  assert.match(
    execFileSync('/usr/bin/xcrun', ['vtool', '-show-build', name], opts),
    /^\s*platform\s+IOSSIMULATOR\s*$/m
  )
}
const pack = (dir, name) => {
  const before = artifactTree(dir)
  const output = join(out, name)
  execFileSync(
    '/usr/bin/ditto',
    ['-c', '-k', '--keepParent', '--norsrc', dir, output],
    options
  )
  assert.deepEqual(artifactTree(dir), before)
  return {
    sha256: digest(output),
    files: artifactDigest(dir)
  }
}
const host = () => {
  const input = join(temp, 'notes')
  stage(input, pilotSources('ios').notes)
  const product = join(temp, 'publication')
  const driver = join(root, 'target/debug/vx-ios')
  execFileSync(driver, [input, product], { ...options, stdio: 'inherit' })
  const app = join(product, 'Hello.app')
  const info = plist(app)
  assert.equal(info.CFBundleIdentifier, iosId)
  assert.equal(info.MinimumOSVersion, '17.0')
  assert.deepEqual(info.UIDeviceFamily, [1, 2])
  assert.equal(info.CFBundleExecutable, 'Hello')
  const binary = join(app, 'Hello')
  platform(app, false)
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', app], options)
  assert(readFileSync(binary).includes('VX_GO_LAUNCH_KEY'))
  for (const [name, header] of [
    ['hello.plan', 'EXPL'],
    ['app.ibc', 'IBC0']
  ])
    assert.equal(readFileSync(join(app, name)).toString('ascii', 0, 4), header)
  return { simulator: pack(app, 'simulator.zip'), executable: digest(binary) }
}

mkdirSync(out)
overlayTools(temp)
const tests = buildObserver()
patchApple(join(root, 'apple'))
execFileSync(
  'cargo',
  [
    'build',
    '--locked',
    '--offline',
    '--config',
    'profile.dev.package."*".opt-level=0',
    '-p',
    'exact-apple-tool',
    '--bin',
    'vx-ios'
  ],
  {
    ...options,
    env: { ...env, CARGO_PROFILE_DEV_DEBUG: '0' },
    stdio: 'inherit'
  }
)
const receipt = {
  format: 1,
  bundle: iosId,
  engine: exact,
  target: 'aarch64-apple-ios-sim',
  commit,
  runId,
  attempt,
  ...tests,
  ...host()
}
const record = join(out, 'build.json')
writeFileSync(record, JSON.stringify(receipt) + '\n', { flag: 'wx' })
console.log('Native Go simulator receipt', digest(record))
