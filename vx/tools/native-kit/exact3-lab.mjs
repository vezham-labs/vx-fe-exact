import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { basename, join, resolve } from 'node:path'

import { androidContributions } from './exact3-android-libs.mjs'
import { kitSummary } from './exact3-kit.mjs'
import {
  releaseApps as apps,
  digest,
  hash,
  manifest,
  verifyNativeModules
} from './exact3-payload.mjs'
import { stageConnected, stageNotes } from './exact3-stage.mjs'
import { withBuildMask } from './exact3-work.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
const run = (cwd, env, tool, ...args) =>
  execFileSync(tool, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 4 * 1024 * 1024
  }).trim()

export const validatePlan = (product, target, plan) => {
  assert(Object.hasOwn(apps, product))
  assert.equal(plan.target, target)
  assert.equal(plan.profile, 'direct')
  assert.equal(plan.release, false)
  assert.equal(plan.distributable, false)
  if (target === 'ios') {
    assert.equal(plan.sdk, 'simulator')
    assert.equal(plan.flavor, 'development')
    assert.equal(plan.module_link, true)
    assert.equal(plan.build_mode, 'local-xcode')
    assert.equal(plan.host.target, 'aarch64-apple-ios-sim')
    assert.equal(plan.host.part, 'ios-sim-host')
    assert.deepEqual(plan.grants, ['module.' + apps[product].provider])
    assert.match(plan.plan_digest, /^[a-f0-9]{64}$/)
    return
  }
  assert.equal(target, 'android')
  assert.equal(plan.format, 'apk')
  assert.deepEqual(plan.blockers, [])
  assert.equal(plan.state, 'prepared')
  assert.equal(plan.build_mode, 'local-android-sdk')
}

export const checkSampleRef = (env, target, commit) => {
  if (env.GITHUB_REF === 'refs/heads/timeline') return
  assert.equal(target, 'android')
  assert.equal(env.GITHUB_REF, 'refs/heads/upgrade/exact3-2027-01')
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.equal(
    env.GITHUB_WORKFLOW_REF,
    'vezham-labs/vx-fe-exact/.github/workflows/exact3-android-compare.yml@' +
      env.GITHUB_REF
  )
  assert.equal(env.GITHUB_WORKFLOW_SHA, commit)
}

export const labRun = (env, commit, product, target) => {
  assert.equal(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.GITHUB_REPOSITORY, 'vezham-labs/vx-fe-exact')
  checkSampleRef(env, target, commit)
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.equal(env.GITHUB_SHA, commit)
  assert.equal(env.VX_COMMIT, commit)
  assert(Object.hasOwn(apps, product))
  assert(['ios', 'android'].includes(target))
  const { GITHUB_RUN_ID: id, GITHUB_RUN_ATTEMPT: attempt } = env
  for (const value of [id, attempt]) assert.match(value, /^[1-9]\d*$/)
  return { id, attempt, commit, product, target, bundle: apps[product].id }
}

export const validateApple = (product, info, arch, build, files) => {
  assert.equal(info.CFBundleIdentifier, apps[product].id)
  assert.equal(info.MinimumOSVersion, '17.0')
  assert.deepEqual(info.UIDeviceFamily, [1, 2])
  assert.equal(arch, 'arm64')
  assert.match(build, /^\s*platform\s+IOSSIMULATOR\s*$/m)
  assert(!files.some(row => row.file.endsWith('.mobileprovision')))
  // vx-bot/NOTE: Simulator installs the executable as 0755 and the resources as 0644.
  // A private shell mask can otherwise change the signed bundle fingerprint at install time.
  for (const row of files)
    assert.equal(
      row.mode,
      row.file === info.CFBundleExecutable ? 0o755 : 0o644,
      'Unexpected simulator file mode for ' + row.file
    )
  for (const name of ['hello.plan', 'app.ibc', info.CFBundleExecutable])
    assert(
      files.some(row => row.file === name && row.size > 0),
      name
    )
}

export const validateAndroid = (
  product,
  badging,
  xml,
  names,
  profile = 'host-dev'
) => {
  assert(['host-dev', 'release'].includes(profile))
  assert.equal(
    badging.match(/^package: name='([^']+)'/m)?.[1],
    apps[product].id
  )
  // vx-bot/NOTE: AAPT2 37 writes minSdkVersion. Older versions use sdkVersion for the same field.
  const minimum = badging
    .split(/\r?\n/)
    .filter(line => /^(?:minSdkVersion|sdkVersion):/.test(line))
  assert.equal(minimum.length, 1, 'Expected one Android minimum SDK')
  assert.match(minimum[0], /^(?:minSdkVersion|sdkVersion):\s*'31'\s*$/)
  assert.match(badging, /^targetSdkVersion:\s*'36'\s*$/m)
  assert.match(badging, /^native-code:\s*'arm64-v8a'\s*$/m)
  const application = xml.match(/<application\b[^>]*>/)?.[0]
  assert(application)
  assert.doesNotMatch(application, /android:networkSecurityConfig=/)
  if (profile === 'release') {
    assert.doesNotMatch(
      application,
      /android:(?:debuggable|testOnly|usesCleartextTraffic)="true"/
    )
    assert.doesNotMatch(xml, /android:networkSecurityConfig=/)
  }
  if (product === 'todos')
    assert.match(
      xml,
      /<uses-permission\b[^>]*\bandroid:name="android\.permission\.INTERNET"/
    )
  if (product === 'todos' && profile === 'host-dev')
    assert.match(application, /android:usesCleartextTraffic="true"/)
  else assert.doesNotMatch(application, /android:usesCleartextTraffic="true"/)
  if (product === 'crm') {
    assert.equal(profile, 'release')
    assert.doesNotMatch(xml, /<uses-permission\b|android\.permission\./)
    assert.doesNotMatch(badging, /^uses-permission\b/m)
    assert(!names.some(name => name.endsWith('/libsqliteJni.so')))
  }
  assert.equal(new Set(names).size, names.length)
  for (const file of [
    'assets/app.plan',
    'assets/app.ibc',
    'classes.dex',
    'lib/arm64-v8a/libexact_android.so',
    ...(product === 'crm' ? [] : ['lib/arm64-v8a/libsqliteJni.so'])
  ])
    assert(names.includes(file), file)
}

export const simulatorArgs = source => [
  'build',
  'simulator',
  'core',
  '--manifest-id',
  '--app',
  join(source, 'app.contract')
]

export const buildArgs = (
  product,
  target,
  source,
  output,
  profile = 'host-dev'
) => {
  assert(Object.hasOwn(apps, product))
  if (target === 'ios') return simulatorArgs(source)
  assert.equal(target, 'android')
  assert(['host-dev', 'release'].includes(profile))
  if (product === 'crm') assert.equal(profile, 'release')
  return [
    'android/hybrid/build.sh',
    source,
    '--out',
    output,
    '--profile',
    profile,
    '--core',
    '--steps',
    '--abis',
    'arm64-v8a',
    ...(product === 'crm' ? ['--offline'] : []),
    ...(product === 'todos' && profile === 'host-dev'
      ? ['--allow-cleartext']
      : [])
  ]
}

// vx-bot/NOTE: Select the single build output independently. The tool report can only confirm its identity.
export const simulatorOutput = (dir, reported) => {
  const root = realpathSync(dir)
  const files = globSync('*/*.app', { cwd: root })
  assert.equal(files.length, 1, 'Expected one simulator product')
  const app = join(root, files[0])
  assert.equal(realpathSync(app), app, 'Unexpected product symlink')
  assert.equal(realpathSync(reported), app, 'Unexpected product path')
  return app
}

const verifiedFingerprint = (bundle, files) => {
  assert.deepEqual(
    manifest(bundle),
    files,
    'The simulator app changed while packaging'
  )
  return hash(JSON.stringify(files))
}

// vx-bot/NOTE: Only fixed system tools receive the validated filesystem paths. The receipt is data, never a command.
const packageSimulator = (bundle, output) => {
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', bundle])
  execFileSync('/usr/bin/ditto', [
    '-c',
    '-k',
    '--keepParent',
    '--norsrc',
    bundle,
    output
  ])
}

export const packageApple = (exec, product, args, output, dir) => {
  mkdirSync(dir)
  const report = JSON.parse(
    withBuildMask(() => exec('target/debug/exact-apple-tool', ...args))
  )
  assert.equal(report.verdict, 'pass')
  assert.deepEqual(report.findings, [])
  const { identifier } = report.result
  const bundle = simulatorOutput(dir, report.result.bundle)
  assert.equal(report.exit_code, 0)
  assert.equal(identifier, apps[product].id)
  assert(bundle.endsWith('.app'))
  const info = JSON.parse(
    exec('plutil', '-convert', 'json', '-o', '-', join(bundle, 'Info.plist'))
  )
  assert.equal(basename(info.CFBundleExecutable), info.CFBundleExecutable)
  assert(!['', '.', '..'].includes(info.CFBundleExecutable))
  const executable = join(bundle, info.CFBundleExecutable)
  assert.equal(realpathSync(executable), executable)
  assert.equal(realpathSync(report.result.executable), executable)
  verifyNativeModules(
    product,
    'ios',
    product === 'crm' && !globSync('ExactModules.json', { cwd: bundle }).length
      ? undefined
      : JSON.parse(readFileSync(join(bundle, 'ExactModules.json'), 'utf8'))
  )
  const files = manifest(bundle)
  validateApple(
    product,
    info,
    exec('xcrun', 'lipo', '-archs', executable),
    exec('xcrun', 'vtool', '-show-build', executable),
    files
  )
  packageSimulator(bundle, output)
  return verifiedFingerprint(bundle, files)
}

// vx-bot/NOTE: Compare bytes with the staged, digest-checked AAR. An APK entry with the right name alone is insufficient.
export const verifySqlite = (source, output, inputs) => {
  const [[aar, [entry]]] = Object.entries(androidContributions)
  const selected = inputs.filter(row => row.file.endsWith('/' + aar))
  assert.equal(selected.length, 1)
  const original = join(source, selected[0].file)
  assert.equal(digest(original), selected[0].sha256)
  const extract = (file, path) =>
    hash(
      execFileSync('unzip', ['-p', file, path], { maxBuffer: 4 * 1024 * 1024 })
    )
  const expected = extract(original, entry)
  assert.equal(
    extract(output, 'lib/arm64-v8a/libsqliteJni.so'),
    expected,
    'SQLite library changed in APK'
  )
}

export const buildAndroid = (
  exec,
  product,
  args,
  output,
  profile = 'host-dev'
) => {
  // vx-bot/NOTE: Only run the pinned Exact builder. Read the packaged JSON after the command exits.
  const [script, source] = args
  assert.equal(script, 'android/hybrid/build.sh')
  const expected = buildArgs(product, 'android', source, output, profile)
  assert.deepEqual(args, expected, 'Unexpected Android build arguments')
  exec(...expected)
  return inspectAndroid(exec, product, output, profile)
}

const inspectAndroid = (exec, product, output, profile) => {
  exec('apksigner', 'verify', '--verbose', output)
  const names = exec('unzip', '-Z1', output).split('\n')
  validateAndroid(
    product,
    exec('aapt2', 'dump', 'badging', output),
    exec('apkanalyzer', 'manifest', 'print', output),
    names,
    profile
  )
  return verifyNativeModules(
    product,
    'android',
    product === 'crm' && !names.includes('assets/ExactModules.json')
      ? undefined
      : JSON.parse(exec('unzip', '-p', output, 'assets/ExactModules.json'))
  )
}

// vx-bot/NOTE: Only the hosted job receives build arguments. Restage to exclude the check reports and test fixtures.
export const buildKit = ({
  root,
  product,
  target,
  inputs,
  env,
  invoke,
  cli
}) => {
  const git = dir => run(dir, env, 'git', 'rev-parse', 'HEAD')
  const identity = labRun(env, git(workspace), product, target)
  const exact = env.EXACT_ROOT
  assert.equal(
    run(workspace, env, 'git', 'status', '--porcelain', '--untracked-files=no'),
    ''
  )
  const source = join(root, product)
  const stage = product === 'todos' ? stageConnected : stageNotes
  stage(source, target)
  assert.deepEqual(manifest(source), inputs)
  const { result: plan } = invoke(
    source,
    'plan',
    'build',
    target,
    ...(target === 'ios' ? ['--sdk', 'simulator'] : []),
    '--plan'
  )
  unlinkSync(join(source, 'plan.json'))
  assert.deepEqual(manifest(source), inputs)
  validatePlan(product, target, plan)
  const dir = join(env.RUNNER_TEMP, 'exact3-kit')
  mkdirSync(dir)
  const file = target === 'ios' ? 'simulator.zip' : 'emulator.apk'
  const output = join(dir, file)
  const args = buildArgs(product, target, source, output)
  const buildEnv = { ...env, EXACT_ANDROID_TOOLS: cli }
  const products = join(root, 'simulator-products')
  if (target === 'ios') buildEnv.EXACT_HOURLY_PRODUCTS = products
  const exec = (...argv) => run(exact, buildEnv, ...argv)
  let appSHA256, fixtureSHA256
  if (target === 'ios')
    appSHA256 = packageApple(exec, product, args, output, products)
  else {
    buildAndroid(exec, product, args, output)
    verifySqlite(source, output, inputs)
    run(
      workspace,
      buildEnv,
      'bash',
      'vx/tools/native/android-fixture/package-fixture.sh'
    )
    fixtureSHA256 = digest(join(dir, 'fixture.apk'))
  }
  const proof = {
    ...identity,
    exact: git(exact),
    purpose: 'lab-only',
    inputs,
    file,
    ...(target === 'ios' ? { appSHA256 } : { fixtureSHA256 }),
    sha256: digest(output)
  }
  writeFileSync(
    join(dir, 'build.json'),
    JSON.stringify(proof, null, 2) + '\n',
    { flag: 'wx' }
  )
  const summary = kitSummary(dir, proof)
  appendFileSync(env.GITHUB_STEP_SUMMARY, summary)
  console.log(summary)
  console.log('Packaged', identity.bundle, file, proof.sha256)
}
