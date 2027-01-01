import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

import { downloadLibrary } from '../native-kit/exact3-android-libs.mjs'
import { kitRevision } from '../native-kit/exact3-kit.mjs'
import {
  buildAndroid,
  buildArgs,
  labRun,
  simulatorOutput,
  validateAndroid,
  validateApple,
  validatePlan
} from '../native-kit/exact3-lab.mjs'
import { apps, hash } from '../native-kit/exact3-payload.mjs'

const root = resolve(import.meta.dirname, '../../..')
const read = file => readFileSync(resolve(root, file), 'utf8')
const commit = 'a'.repeat(40)

test('the simulator lab accepts only a matching manual timeline run', () => {
  const env = {
    GITHUB_ACTIONS: 'true',
    GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact',
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/timeline',
    GITHUB_SHA: commit,
    VX_COMMIT: commit,
    GITHUB_RUN_ID: '4242',
    GITHUB_RUN_ATTEMPT: '2'
  }
  const run = (input, product = 'todos', target = 'ios') =>
    labRun(input, commit, product, target)
  assert.equal(run(env).bundle, apps.todos.id)
  assert.equal(run(env, 'notes', 'android').attempt, '2')
  for (const delta of [
    { GITHUB_ACTIONS: '' },
    { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_REPOSITORY: 'fork/other' },
    { GITHUB_SHA: 'b'.repeat(40) },
    { VX_COMMIT: 'a'.repeat(8) },
    { GITHUB_REF: 'refs/heads/demo' },
    { GITHUB_RUN_ID: '00' },
    { GITHUB_RUN_ATTEMPT: '0' }
  ])
    assert.throws(() => run({ ...env, ...delta }))
  assert.throws(() => run(env, 'constructor'))
  assert.throws(() => run(env, 'todos', 'device'))
})

test('public lab setup accepts reviewed Android workflows only on timeline', () => {
  const script = read('vx/tools/native/prepare-exact3-lab.sh')
  const end = script.indexOf('test "$(git rev-parse HEAD)"')
  assert(end > 0)
  const check = (workflow, changes = {}) =>
    execFileSync('bash', ['-c', script.slice(0, end)], {
      env: {
        GITHUB_ACTIONS: 'true',
        GITHUB_EVENT_NAME: 'workflow_dispatch',
        GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact',
        GITHUB_REF: 'refs/heads/timeline',
        GITHUB_SHA: commit,
        GITHUB_WORKFLOW_SHA: commit,
        GITHUB_WORKFLOW_REF:
          'vezham-labs/vx-fe-exact/.github/workflows/exact3-' +
          workflow +
          '.yml@refs/heads/timeline',
        VX_COMMIT: commit,
        VX_TARGET: 'android',
        ...changes
      },
      stdio: 'pipe'
    })
  for (const workflow of [
    'native-go',
    'android-compare',
    'mobile-lab',
    'products'
  ])
    check(workflow)
  assert.throws(() => check('other'))
  for (const change of [
    { GITHUB_REF: 'refs/heads/upgrade/exact3-2027-01' },
    { GITHUB_REPOSITORY: 'fork/other' },
    { GITHUB_EVENT_NAME: 'push' },
    { GITHUB_WORKFLOW_SHA: '2'.repeat(40) },
    { GITHUB_SHA: '2'.repeat(40) }
  ])
    assert.throws(() => check('native-go', change))
})

test('manual mobile workflow pins Exact 3 and limits output to one lab kit', () => {
  const text = read('.github/workflows/exact3-mobile-lab.yml')
  const w = parse(text)
  assert.deepEqual(Object.keys(w.on), ['workflow_dispatch'])
  assert.deepEqual(w.permissions, { contents: 'read' })
  const { product, target, commit: revision } = w.on.workflow_dispatch.inputs
  assert.deepEqual(product.options, ['todos', 'notes'])
  assert.deepEqual(target.options, ['ios', 'android'])
  for (const value of [product, target, revision])
    assert.equal(value.required, true)
  const job = w.jobs.lab
  const alternate = w.on.workflow_dispatch.inputs.use_macos_26
  assert.equal(alternate.type, 'boolean')
  assert.equal(alternate.default, false)
  assert.equal(
    job['runs-on'],
    "${{ inputs.target == 'ios' && (inputs.use_macos_26 && 'macos-26' || vars.VX_IOS_RUNNER || 'xcode-27') || 'ubuntu-24.04' }}"
  )
  assert.match(job.if, /github\.sha == inputs\.commit/)
  assert.match(job.if, /refs\/heads\/timeline/)
  assert.doesNotMatch(text, /secrets\.|pull_request|testflight|exact2/i)
  for (const step of job.steps) {
    if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/)
    if (step.run) execFileSync('bash', ['-n', '-c', step.run])
  }
  const [fe, exact] = job.steps
  for (const step of [fe, exact])
    assert.equal(step.with['persist-credentials'], false)
  assert.equal(fe.with.ref, '${{ github.sha }}')
  assert.equal(exact.with.repository, 'expo/exact')
  assert.equal(exact.with.ref, kitRevision)
  assert(
    read('vx/tools/native-kit/exact3-runtime.mjs').includes(exact.with.ref)
  )
  const [prepare, build, upload] = job.steps.slice(-3)
  assert.equal(prepare.run, 'bash vx/tools/native/prepare-exact3-lab.sh')
  execFileSync('bash', ['-n', resolve(root, prepare.run.slice(5))])
  assert.equal(
    build.run,
    'node vx/tools/native/exact3-mobile.mjs "$VX_PRODUCT" "$VX_TARGET" --hosted'
  )
  assert.match(upload.uses, /^actions\/upload-artifact@/)
  assert.equal(
    upload.with.name,
    'exact3-${{ inputs.product }}-${{ inputs.target }}-${{ github.run_id }}-${{ github.run_attempt }}-${{ github.sha }}'
  )
  assert.equal(upload.with.path, '${{ runner.temp }}/exact3-kit/')
  assert.equal(upload.with['if-no-files-found'], 'error')
  assert.equal(upload.with['retention-days'], 3)
})

const direct = { release: false, profile: 'direct', distributable: false }
for (const [product, app] of Object.entries(apps)) {
  test(
    product +
      ' requires a simulator module link and a complete dual-family app',
    () => {
      const plan = {
        ...direct,
        target: 'ios',
        sdk: 'simulator',
        flavor: 'development',
        module_link: true,
        build_mode: 'local-xcode',
        plan_digest: hash('app'),
        grants: ['module.' + app.provider],
        host: { target: 'aarch64-apple-ios-sim', part: 'ios-sim-host' }
      }
      const check = delta => validatePlan(product, 'ios', { ...plan, ...delta })
      check({})
      for (const delta of [
        { sdk: 'device' },
        { module_link: false },
        { release: true },
        { grants: [] },
        { host: { target: 'aarch64-apple-ios' } },
        { distributable: true }
      ])
        assert.throws(() => check(delta))
      assert.deepEqual(buildArgs(product, 'ios', 'src', 'unused'), [
        'build',
        'simulator',
        'core',
        '--manifest-id',
        '--app',
        'src/app.contract'
      ])
      const info = {
        CFBundleIdentifier: app.id,
        CFBundleExecutable: 'pilot',
        MinimumOSVersion: '17.0',
        UIDeviceFamily: [1, 2]
      }
      const files = ['pilot', 'hello.plan', 'app.ibc'].map(file => ({
        file,
        mode: file === 'pilot' ? 0o755 : 0o644,
        size: 1
      }))
      const verify = (
        delta = {},
        arch = 'arm64',
        platform = 'IOSSIMULATOR',
        rows = files
      ) =>
        validateApple(
          product,
          { ...info, ...delta },
          arch,
          '  platform ' + platform + '\n   minos 17.0',
          rows
        )
      verify()
      for (const [index, mode] of [
        [0, 0o700],
        [0, 0o644],
        [1, 0o600],
        [2, 0o755],
        [1, 0o666]
      ]) {
        const changed = files.map((row, i) =>
          i === index ? { ...row, mode } : row
        )
        assert.throws(
          () => verify({}, 'arm64', 'IOSSIMULATOR', changed),
          /file mode/
        )
      }
      assert.throws(() => verify({ CFBundleIdentifier: 'app.vezham.todos' }))
      assert.throws(() => verify({ UIDeviceFamily: [1] }))
      assert.throws(() => verify({}, 'x86_64'))
      assert.throws(() => verify({}, 'arm64', 'IOS'))
      assert.throws(() =>
        verify({}, 'arm64', 'IOSSIMULATOR', files.slice(0, 2))
      )
      assert.throws(() =>
        verify({}, 'arm64', 'IOSSIMULATOR', [
          ...files,
          { file: 'embedded.mobileprovision' }
        ])
      )
    }
  )

  test(
    product + ' rejects a blocked Android plan or an incompatible emulator APK',
    () => {
      const plan = {
        ...direct,
        target: 'android',
        format: 'apk',
        state: 'prepared',
        build_mode: 'local-android-sdk',
        blockers: []
      }
      validatePlan(product, 'android', plan)
      for (const delta of [
        { state: 'blocked' },
        { blockers: ['SDK missing'] },
        { format: 'aab' },
        { release: true },
        { build_mode: null }
      ])
        assert.throws(() =>
          validatePlan(product, 'android', { ...plan, ...delta })
        )
      const http = product === 'todos'
      const args = buildArgs(product, 'android', 'src', 'lab.apk')
      assert.equal(args.includes('--allow-cleartext'), http)
      assert(
        args.includes('--core') &&
          args.includes('host-dev') &&
          !args.includes('--all-features')
      )
      const badging =
        "package: name='" +
        app.id +
        "' versionCode='1'\nminSdkVersion:'31'\ntargetSdkVersion:'36'\nnative-code: 'arm64-v8a'"
      const xml =
        '<manifest><uses-permission android:name="android.permission.INTERNET"/><application android:usesCleartextTraffic="' +
        http +
        '"/></manifest>'
      const names = [
        'assets/app.plan',
        'assets/app.ibc',
        'classes.dex',
        'lib/arm64-v8a/libexact_android.so',
        'lib/arm64-v8a/libsqliteJni.so'
      ]
      const verify = (badge = badging, data = xml, rows = names) =>
        validateAndroid(product, badge, data, rows)
      verify()
      verify(badging.replace('minSdkVersion:', 'sdkVersion:'))
      for (const other of [
        badging + "\nsdkVersion:'29'",
        badging.replace('minSdkVersion:', 'unknown:'),
        badging.replace("targetSdkVersion:'36'", "targetSdkVersion:'35'"),
        badging.replace(app.id, 'other'),
        badging.replace('31', '29'),
        badging.replace('arm64-v8a', 'x86_64')
      ])
        assert.throws(() => verify(other))
      assert.throws(() =>
        verify(badging, xml.replace(String(http), String(!http)))
      )
      assert.throws(() =>
        verify(
          badging,
          xml.replace(
            '<application',
            '<application android:networkSecurityConfig="any"'
          )
        )
      )
      assert.throws(() => verify(badging, xml, names.slice(0, -1)))
      assert.throws(() => verify(badging, xml, [...names, 'classes.dex']))
    }
  )
}

test('simulator builder only packages one real bundle from the isolated build directory', () => {
  const root = realpathSync(
    mkdtempSync(resolve(tmpdir(), 'vx-simulator-products-'))
  )
  try {
    const dir = resolve(root, 'products')
    const app = resolve(dir, 'run/Notes.app')
    const foreign = resolve(root, 'other.app')
    mkdirSync(foreign)
    mkdirSync(app, { recursive: true })
    assert.equal(simulatorOutput(dir, app), app)
    assert.throws(
      () => simulatorOutput(dir, foreign),
      /Unexpected product path/
    )
    mkdirSync(resolve(dir, 'run/second.app'))
    assert.throws(
      () => simulatorOutput(dir, app),
      /Expected one simulator product/
    )
    const linked = resolve(root, 'linked')
    mkdirSync(resolve(linked, 'run'), { recursive: true })
    const link = resolve(linked, 'run/Notes.app')
    symlinkSync(foreign, link)
    assert.throws(
      () => simulatorOutput(linked, link),
      /Unexpected product symlink/
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('Android downloads keep the same pin on every route and exclude unlisted coordinates', t => {
  const warnings = t.mock.method(console, 'warn', () => undefined)
  const routes = []
  const bad = url => {
    routes.push(new URL(url))
    return Buffer.from('wrong artifact')
  }
  const jar = 'kotlin-compiler-embeddable-2.2.21.jar'
  assert.throws(
    () => downloadLibrary(jar, bad),
    error =>
      error instanceof AggregateError &&
      error.errors.length === 2 &&
      error.errors.every(
        item =>
          item.expected === error.errors[0].expected &&
          /Unexpected library digest/.test(item.message)
      )
  )
  assert.deepEqual(
    routes.map(url => url.origin),
    [
      'https://repo.maven.apache.org',
      'https://maven-central.storage-download.googleapis.com'
    ]
  )
  assert.equal(routes[0].pathname, routes[1].pathname)
  assert.throws(
    () => downloadLibrary('sqlite-android-2.6.2.aar', bad),
    /No verified download/
  )
  assert.equal(routes[2].origin, 'https://dl.google.com')
  assert.throws(
    () => downloadLibrary('../' + jar, bad),
    /Unknown Android dependency/
  )
  assert.equal(routes.length, 3)
  assert.equal(warnings.mock.callCount(), 3)
})

test('both clean builders install the CLI Markdown reader target alongside the requested platform', () => {
  for (const kind of ['lab', 'mac']) {
    const script = read('vx/tools/native/prepare-exact3-' + kind + '.sh')
    const install = script
      .split('\n')
      .find(line => line.startsWith('rustup toolchain install '))
    assert(install && script.indexOf(install) < script.indexOf('cargo build'))
    assert(install.includes('--component rust-src'))
    assert(
      install.endsWith(
        kind === 'lab'
          ? '--target "wasm32-unknown-unknown,$target"'
          : '--target wasm32-unknown-unknown'
      )
    )
    if (kind === 'lab') {
      assert(script.includes('target=aarch64-apple-ios-sim'))
      assert(script.includes('target=aarch64-linux-android'))
    }
  }
})

test('Native Go on Exact 3 builds an isolated Android emulator APK only for a pinned manual dispatch', () => {
  const base = parse(read('.github/workflows/exact3-mobile-lab.yml')).jobs.lab
  const text = read('.github/workflows/exact3-native-go.yml')
  const job = parse(text)
  assert.deepEqual(job.permissions, { contents: 'read' })
  assert.deepEqual(Object.keys(job.on), ['workflow_dispatch'])
  assert.deepEqual(Object.keys(job.on.workflow_dispatch.inputs), ['commit'])
  assert.equal(job.on.workflow_dispatch.inputs.commit.required, true)
  assert.deepEqual(Object.keys(job.jobs), ['preview'])
  const preview = job.jobs.preview
  assert.equal(preview['runs-on'], 'ubuntu-24.04')
  assert.equal(
    preview.if,
    "github.repository == 'vezham-labs/vx-fe-exact' && github.ref == 'refs/heads/timeline' && github.sha == inputs.commit"
  )
  const prepare = read('vx/tools/native/prepare-exact3-lab.sh')
  assert(prepare.includes('test "$GITHUB_WORKFLOW_SHA" = "$VX_COMMIT"'))
  assert(prepare.includes('exact3-native-go.yml@$GITHUB_REF'))
  assert.equal(preview.env.VX_TARGET, 'android')
  assert.deepEqual(preview.steps.slice(0, -2), base.steps.slice(0, -2))
  assert.equal(
    preview.steps.at(-2).run,
    'node apps-internals/native-go/tools/exact3/android.mjs --hosted'
  )
  const upload = preview.steps.at(-1)
  assert.deepEqual(
    { ...upload.with, name: '' },
    { ...base.steps.at(-1).with, name: '' }
  )
  assert.equal(upload.uses, base.steps.at(-1).uses)
  assert.equal(
    upload.with.name,
    'exact3-native-go-android-${{ github.run_id }}-${{ github.run_attempt }}-${{ github.sha }}'
  )
  assert.doesNotMatch(text, /secrets\.|pull_request|testflight|exact2/i)
})
test('Intel and Apple silicon hosts select their own tools and keep the arm64 simulator and device SDKs separate', () => {
  const flow = parse(read('.github/workflows/exact3-native-go-ios.yml'))
  const inputs = flow.on.workflow_dispatch.inputs
  assert.equal(inputs.use_intel.type, 'boolean')
  assert.equal(inputs.use_intel.default, false)
  assert.equal(inputs.use_macos_26.default, false)
  const job = flow.jobs.preview
  assert.equal(
    job['runs-on'],
    "${{ inputs.use_intel && 'macos-26-intel' || inputs.use_macos_26 && 'macos-26' || vars.VX_IOS_RUNNER || 'xcode-27' }}"
  )
  assert.equal(
    job.env.VX_IOS_HOST_ARCH,
    "${{ inputs.use_intel && 'x64' || 'arm64' }}"
  )
  assert(job.if.includes('!(inputs.use_intel && inputs.use_macos_26)'))
  assert.deepEqual(flow.permissions, { contents: 'read' })
  const arm = parse(read('.github/workflows/exact3-mobile-lab.yml')).jobs.lab
  assert.equal(arm.env.VX_IOS_HOST_ARCH, undefined)
  assert.deepEqual(job.steps.slice(0, -2), arm.steps.slice(0, -2))
  const hosted = read('apps-internals/native-go/tools/exact3/ios-hosted.mjs')
  assert(hosted.includes('assert.equal(process.arch, env.VX_IOS_HOST_ARCH)'))
  assert(
    hosted.includes("assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted')")
  )
  assert(
    hosted.includes(
      'buildSimulator(env.RUNNER_TEMP, { commit, runId, attempt })'
    )
  )
  const compiler = read('apps-internals/native-go/tools/exact3/ios-build.mjs')
  for (const part of [
    "'ARCHS=arm64'",
    "target: 'aarch64-apple-ios-sim'",
    "'lipo', '-archs'",
    "'vtool', '-show-build'",
    'platform(app, false)',
    'platform(runner, true)'
  ])
    assert(compiler.includes(part), part)
  // vx-bot/NOTE: Exercise only host selection, with no network, SDK or installer.
  const script = read('vx/tools/native/prepare-exact3-lab.sh')
  const start = script.indexOf('    case "${VX_IOS_HOST_ARCH')
  const end = script.indexOf('    ;;\n', start)
  assert(start >= 0 && end > start)
  const select = (
    machine,
    arch = '',
    target = 'ios',
    runner = 'github-hosted'
  ) =>
    execFileSync(
      'bash',
      [
        '-c',
        [
          'set -eu',
          'uname() { echo "$MACHINE"; }',
          'xcrun() { test "$1" = --sdk && sdk="$2"; }',
          script.slice(start, end),
          'echo "$platform $target $sdk"'
        ].join('\n')
      ],
      {
        env: {
          MACHINE: machine,
          VX_IOS_HOST_ARCH: arch,
          VX_TARGET: target,
          RUNNER_ENVIRONMENT: runner
        },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      }
    ).trim()
  assert.equal(
    select('Darwin arm64'),
    'darwin-arm64 aarch64-apple-ios-sim iphonesimulator'
  )
  assert.equal(
    select('Darwin x86_64', 'x64'),
    'darwin-x64 aarch64-apple-ios-sim iphonesimulator'
  )
  assert.equal(
    select('Darwin arm64', 'arm64', 'ios-device'),
    'darwin-arm64 aarch64-apple-ios iphoneos'
  )
  assert.equal(
    select('Darwin x86_64', 'x64', 'ios-device'),
    'darwin-x64 aarch64-apple-ios iphoneos'
  )
  for (const args of [
    ['Darwin x86_64'],
    ['Darwin arm64', 'x64'],
    ['Linux x86_64', 'x64'],
    ['Darwin arm64', 'unexpected'],
    ['Darwin x86_64', 'arm64', 'ios-device'],
    ['Darwin arm64', 'arm64', 'ios-device', 'self-hosted']
  ])
    assert.throws(() => select(...args))
})

test('Android releases reject alternate commands, output paths and lab flags before execution', () => {
  const args = buildArgs('todos', 'android', 'src', 'out.apk', 'release')
  const calls = []
  assert.throws(() => buildArgs('crm', 'android', 'src', 'out.apk'))
  for (const flags of [
    [],
    ['--offline', '--allow-cleartext'],
    ['--offline', '--all-features']
  ])
    assert.throws(() =>
      buildAndroid(
        (...argv) => calls.push(argv),
        'crm',
        [...args, ...flags],
        'out.apk',
        'release'
      )
    )
  for (const invalid of [
    args.with(0, 'other.sh'),
    args.with(3, 'other.apk'),
    args.with(5, 'host-dev'),
    [...args, '--allow-cleartext']
  ]) {
    assert.throws(() =>
      buildAndroid(
        (...argv) => calls.push(argv),
        'todos',
        invalid,
        'out.apk',
        'release'
      )
    )
  }
  assert.deepEqual(calls, [])
  assert.throws(
    () =>
      buildAndroid(
        (...argv) => {
          calls.push(argv)
          throw new Error('stop after dispatch')
        },
        'todos',
        args,
        'out.apk',
        'release'
      ),
    /stop after dispatch/
  )
  assert.deepEqual(calls, [args])
})

test('private Duo preparation uses pinned tools and fails before setup on a hosted job or unsafe path', () => {
  const path = 'vx/tools/native/private-native-go-ios.sh'
  const source = read(path)
  const pins = read(
    'vx/tools/native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh'
  )
  const primary = read('vx/tools/native/prepare-exact3-lab.sh')
  for (const name of [
    'bun-v1.4.5',
    '1.28.2/aarch64-apple-darwin/rustup-init'
  ]) {
    const digest = pins.match(
      new RegExp(name + '[^\\n]+\\n +([a-f0-9]{64})')
    )?.[1]
    assert(digest && source.includes(digest))
  }
  for (const pkg of ['@esbuild/', '@typescript/typescript-']) {
    const prefix = pkg + '$platform@'
    const version = primary.split(prefix)[1]?.split('"')[0]
    assert(version && source.includes(pkg + 'darwin-arm64@' + version))
  }
  assert(source.includes(kitRevision))
  const options = { cwd: root, stdio: 'pipe' }
  execFileSync('bash', ['-n', path], options)
  for (const [key, expected] of [
    ['GITHUB_ACTIONS', 'mode'],
    ['CI_XCODE_CLOUD', 'mode'],
    ['LAB', 'workspace']
  ]) {
    const env = {
      ...process.env,
      LAB: '/private/tmp',
      GITHUB_ACTIONS: '',
      CI_XCODE_CLOUD: '',
      [key]: 'invalid'
    }
    assert.throws(
      () => execFileSync('bash', [path, 'build'], { ...options, env }),
      error =>
        error.status === 1 &&
        error.stderr.toString().includes('refused (' + expected + ')')
    )
  }
})
