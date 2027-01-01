import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

import {
  apps,
  hash,
  manifest,
  proofDigest
} from '../native-kit/exact3-payload.mjs'
import { stageCrm } from '../native-kit/exact3-stage.mjs'
import { serializeReport } from './exact3-evidence.mjs'
import {
  iosPair,
  repoRun,
  sampleReport,
  scratch
} from './exact3-mac-fixtures.mjs'
import {
  checkCloud,
  cloudAction,
  cloudContext,
  decodeLog,
  emit,
  lines
} from './xcode-cloud.mjs'

const env = {
  CI_XCODE_CLOUD: 'TRUE',
  CI_PRODUCT_PLATFORM: 'macOS',
  CI_START_CONDITION: 'manual',
  CI_XCODEBUILD_ACTION: 'build',
  CI_PRODUCT: 'ConnectedTodos',
  CI_PRODUCT_ID: randomUUID(),
  CI_PRIMARY_REPOSITORY_PATH: '/Volumes/workspace/repository',
  CI_PROJECT_FILE_PATH:
    '/Volumes/workspace/repository/vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj',
  CI_XCODEBUILD_EXIT_CODE: '0',
  CI_WORKFLOW_ID: randomUUID(),
  CI_BUILD_ID: randomUUID(),
  CI_COMMIT: repoRun.GITHUB_SHA,
  VX_REVIEWED_COMMIT: repoRun.GITHUB_SHA,
  CI_XCODE_SCHEME: 'ExactMacFirst'
}
const expected = {
  VX_XCODE_PRODUCT_ID: env.CI_PRODUCT_ID,
  VX_XCODE_WORKFLOW_ID: env.CI_WORKFLOW_ID,
  VX_XCODE_BUILD_ID: env.CI_BUILD_ID,
  VX_REVIEWED_COMMIT: env.CI_COMMIT
}
const pairFor = t => {
  const first = { action: cloudAction(env), reports: {} }
  for (const name of ['todos', 'notes']) {
    const r = sampleReport(t, name)
    Object.assign(r.toolchain, {
      exact: '55ff8f57f04f6047f1d2c2ddbf90c2621808eca9',
      node: 'v24.19.0',
      swift: 'Swift\nTarget: arm64-apple-macosx26.0',
      rust: 'rustc 1.100.1 (test)',
      bun: '1.4.5',
      typescript: 'Version 7.0.2',
      esbuild: '0.28.2'
    })
    r.digest = proofDigest(r)
    r.buildId = randomUUID()
    first.reports[name] = r
  }
  const next = structuredClone(first)
  next.action.scheme = 'ExactMacSecond'
  for (const report of Object.values(next.reports))
    report.buildId = randomUUID()
  return [first, next]
}
test('manual unsigned Mac builds require a reviewed revision and two action logs', t => {
  for (const [key, value] of Object.entries({
    CI_XCODE_CLOUD: 'FALSE',
    CI_START_CONDITION: 'push',
    CI_XCODEBUILD_ACTION: 'archive',
    CI_PRODUCT: 'Notes',
    CI_PRODUCT_ID: '',
    CI_PROJECT_FILE_PATH: '/other/ConnectedTodos.xcodeproj',
    CI_BUNDLE_ID: apps.notes.id,
    CI_XCODEBUILD_EXIT_CODE: '1',
    CI_PRODUCT_PLATFORM: 'iOS',
    CI_COMMIT: 'e'.repeat(40),
    CI_XCODE_SCHEME: 'Other',
    CI_WORKFLOW_ID: '',
    CI_BUILD_ID: ''
  }))
    assert.throws(() => cloudAction({ ...env, [key]: value }))
  const pair = pairFor(t)
  const read = pair.map(r =>
    decodeLog(
      lines(r)
        .map(l => '[time] ' + l)
        .join('\r\n')
    )
  )
  assert.deepEqual(read, pair)
  const out = checkCloud(expected, read)
  assert.equal(out.digests.todos, pair[0].reports.todos.digest)
  assert.equal(out.digests.notes, pair[0].reports.notes.digest)
  assert.throws(() => checkCloud(expected, [pair[0], pair[0]]))
  for (const change of [
    b => (b.action.product = randomUUID()),
    b => (b.action.build = randomUUID()),
    b => (b.action.workflow = randomUUID()),
    b => (b.action.commit = 'f'.repeat(40)),
    b => delete b.reports.notes,
    b => (b.reports.todos.run = { id: '1' }),
    b => (b.reports.todos.symbolUuid = ''),
    b => (b.reports.notes.buildId = pair[0].reports.notes.buildId),
    b => (b.reports.todos.toolchain.exact = 'a'.repeat(40)),
    b => {
      b.reports.notes.payload[0].size++
      b.reports.notes.digest = proofDigest(b.reports.notes)
    }
  ]) {
    const diff = structuredClone(pair)
    change(diff[1])
    assert.throws(() => checkCloud(expected, diff))
  }
})
test('missing, duplicated and damaged Apple receipt lines fail closed', t => {
  const rows = lines(pairFor(t)[0])
  for (const changed of [
    rows.slice(1),
    rows.slice(0, -1),
    [...rows, rows[0]],
    [...rows, ...rows],
    [rows[0] + 'A', ...rows.slice(1)]
  ]) {
    assert.throws(() => decodeLog(changed.join('\n')))
  }
})
test('Xcode project shares two schemes and refuses automatic and archive actions before setup', () => {
  const dir = resolve(import.meta.dirname, '../native/xcode-cloud')
  const project = join(dir, 'ConnectedTodos.xcodeproj')
  const source = readFileSync(join(project, 'project.pbxproj'), 'utf8')
  assert(source.includes('PRODUCT_BUNDLE_IDENTIFIER = ' + apps.todos.id + ';'))
  assert(source.includes('CODE_SIGNING_ALLOWED = NO;'))
  assert(source.includes('ENABLE_USER_SCRIPT_SANDBOXING = YES;'))
  const files = [
    'Info.plist',
    'MacOS/ConnectedTodos',
    'Resources/ExactModules.json',
    'Resources/app.ibc',
    'Resources/plan.bin'
  ]
  const script = JSON.parse(source.match(/shellScript = (".*");/)[1])
  for (const [i, file] of files.entries()) {
    assert(
      source.includes('$(SRCROOT)/.pilot/ConnectedTodos.app/Contents/' + file)
    )
    assert(
      source.includes(
        '$(TARGET_BUILD_DIR)/$(FULL_PRODUCT_NAME)/Contents/' + file
      )
    )
    assert(
      script.includes(
        `/bin/cp -X "$SCRIPT_INPUT_FILE_${i}" "$SCRIPT_OUTPUT_FILE_${i}"`
      )
    )
  }
  assert(!script.includes('ditto'))
  for (const slot of ['First', 'Second']) {
    const scheme = readFileSync(
      join(project, 'xcshareddata/xcschemes/ExactMac' + slot + '.xcscheme'),
      'utf8'
    )
    assert(scheme.includes('BuildableName="ConnectedTodos.app"'))
  }
  for (const action of ['pre', 'post']) {
    const file = join(dir, 'ci_scripts/ci_' + action + '_xcodebuild.sh')
    assert(statSync(file).mode & 0o100)
    execFileSync('bash', ['-n', file])
    assert.throws(() =>
      execFileSync('bash', [file], {
        env: { ...env, CI_XCODEBUILD_ACTION: 'archive' },
        stdio: 'pipe'
      })
    )
  }
})

test('only the unchanged Xcode application produces a complete log receipt', t => {
  const root = scratch(t)
  const dest = join(root, 'vx/tools/native/xcode-cloud/.pilot')
  const built = join(root, 'Build/Products/Release/ConnectedTodos.app')
  mkdirSync(dest, { recursive: true })
  mkdirSync(built, { recursive: true })
  writeFileSync(join(built, 'sample'), 'unchanged')
  const [record] = pairFor(t)
  record.reports.todos.payload = manifest(built)
  record.reports.todos.digest = proofDigest(record.reports.todos)
  for (const [name, item] of Object.entries(record.reports))
    writeFileSync(join(dest, name + '.json'), serializeReport(item))
  const actual = {
    ...env,
    CI_PROJECT_FILE_PATH: join(
      root,
      'vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj'
    ),
    CI_PRIMARY_REPOSITORY_PATH: root,
    CI_DERIVED_DATA_PATH: root
  }
  assert.deepEqual(decodeLog(emit(actual).join('\n')), record)
  writeFileSync(join(built, 'sample'), 'changed')
  assert.throws(() => emit(actual), /Xcode changed/)
})

test('build-only Apple products must match the reviewed project and authenticated product ID', t => {
  const file = resolve(
    import.meta.dirname,
    '../native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh'
  )
  const script = readFileSync(file, 'utf8')
  const end = script.indexOf('[[ "$(uname -sm)"')
  assert(end > 0)
  const preflight = values =>
    execFileSync('bash', ['-eu', '-c', script.slice(0, end)], {
      env: values,
      stdio: 'pipe'
    })
  const preview = { ...env, VX_XCODE_NATIVE_GO: '1', CI_BRANCH: 'timeline' }
  preflight(preview)
  assert.equal(cloudContext(preview).commit, env.CI_COMMIT)
  for (const change of [
    { CI_BRANCH: 'upgrade/exact3-2027-01' },
    { CI_BRANCH: '' },
    { CI_COMMIT: '2'.repeat(40) },
    { VX_XCODE_NATIVE_GO: '0' },
    { VX_XCODE_INCLUDE_IOS: '1' },
    { VX_XCODE_RECOVERY: '1' }
  ]) {
    const invalid = { ...preview, ...change }
    assert.throws(() => preflight(invalid))
    assert.throws(() => cloudContext(invalid))
  }
  for (const values of [
    env,
    { ...env, CI_BUNDLE_ID: apps.todos.id },
    { ...env, VX_XCODE_INCLUDE_IOS: '1' }
  ]) {
    preflight(values)
    assert.equal(cloudAction(values).product, env.CI_PRODUCT_ID)
  }
  for (const bad of [
    { CI_PRODUCT: 'Notes' },
    { CI_PRODUCT_ID: 'invalid' },
    { VX_XCODE_INCLUDE_IOS: 'yes' },
    { VX_XCODE_INCLUDE_IOS: '' },
    { GITHUB_ACTIONS: 'true' },
    { CI_BUNDLE_ID: '' },
    { CI_BUNDLE_ID: apps.notes.id },
    { CI_PROJECT_FILE_PATH: '/tmp/Other.xcodeproj' },
    { CI_START_CONDITION: 'push' },
    { CI_COMMIT: 'd'.repeat(40) }
  ]) {
    const values = { ...env, ...bad }
    assert.throws(() => preflight(values), JSON.stringify(bad))
    assert.throws(() => cloudAction(values))
  }
  const pair = pairFor(t)
  assert.throws(() =>
    checkCloud({ ...expected, VX_XCODE_PRODUCT_ID: randomUUID() }, pair)
  )
})

const appleReview = { ...expected, VX_XCODE_INCLUDE_IOS: '1' }
const applePair = t => {
  const pair = pairFor(t)
  const devices = iosPair(t)
  for (const [i, item] of pair.entries()) {
    const { products } = devices[i]
    for (const product of ['todos', 'notes']) {
      const sample = products[product]
      sample.build.toolchain = {
        ...item.reports[product].toolchain,
        hostArch: 'arm64',
        deviceSdk: '23F81a'
      }
      sample.digest = hash(JSON.stringify(sample.build))
    }
    item.ios = {
      action: structuredClone(item.action),
      kind: 'unsigned-ios-pilots',
      compilations: { todos: randomUUID(), notes: randomUUID() },
      distributable: false,
      products
    }
  }
  return pair
}

test('Apple compares both unsigned device and Mac products from two isolated actions', t => {
  const pair = applePair(t)
  const read = pair.map(report => decodeLog(lines(report).join('\n')))
  const result = checkCloud(appleReview, read)
  for (const name of ['todos', 'notes']) {
    assert.equal(result.digests[name], pair[0].reports[name].digest)
    assert.equal(result.iosDigests[name], pair[1].ios.products[name].digest)
  }
  assert.throws(() => checkCloud(expected, pair), /combined/)
  assert.throws(() => checkCloud(appleReview, pairFor(t)), /Missing iOS/)
  assert.throws(() =>
    checkCloud({ ...expected, VX_XCODE_INCLUDE_IOS: 'yes' }, pair)
  )
  for (const mutate of [
    entry => delete entry.ios,
    entry => delete entry.ios.products.todos,
    entry => delete entry.ios.products.notes,
    entry => (entry.ios.products.notes = entry.ios.products.todos),
    entry => (entry.ios.action.scheme = 'ExactMacFirst'),
    entry => (entry.ios.action.build = randomUUID()),
    entry => (entry.ios.action.commit = '0'.repeat(40)),
    entry => (entry.ios.compilations.notes = pair[0].ios.compilations.notes),
    entry => (entry.ios.compilations.todos = entry.reports.notes.buildId),
    entry => (entry.ios.compilations.todos = 'invented'),
    entry => (entry.ios.distributable = true),
    entry => (entry.ios.kind = 'ios-worker-preflight'),
    entry => (entry.ios.run = { id: '1' }),
    entry => (entry.ios.products.notes.symbols = ''),
    entry => (entry.ios.products.todos.approval = ''),
    entry => (entry.ios.products.notes.digest = 'a'.repeat(64))
  ]) {
    const changed = structuredClone(pair)
    mutate(changed[1])
    assert.throws(() => checkCloud(appleReview, changed))
  }
  for (const mutate of [
    build => (build.inputs.plan = hash('new plan')),
    build => build.payload[0].size++,
    build => (build.payload[1].mode = 0o600),
    build => (build.toolchain.deviceSdk = 'other')
  ]) {
    const changed = structuredClone(pair)
    const record = changed[1].ios.products.notes
    mutate(record.build)
    record.digest = hash(JSON.stringify(record.build))
    assert.throws(() => checkCloud(appleReview, changed), /differ/)
  }
  for (const key of ['hostArch', 'swift', 'xcode', 'cargoLock']) {
    const changed = structuredClone(pair)
    for (const entry of changed)
      for (const record of Object.values(entry.ios.products)) {
        record.build.toolchain[key] =
          key === 'hostArch' ? 'x64' : hash('changed')
        record.digest = hash(JSON.stringify(record.build))
      }
    assert.throws(() => checkCloud(appleReview, changed))
  }
})

test('the Apple verification command rejects an incomplete platform pair', t => {
  const root = scratch(t)
  const verify = (reports, mode) => {
    const paths = reports.map((entry, i) => {
      const path = join(root, i + '.log')
      writeFileSync(path, lines(entry).join('\n'))
      return path
    })
    return JSON.parse(
      execFileSync(process.execPath, ['xcode-cloud.mjs', ...mode], {
        cwd: import.meta.dirname,
        stdio: 'pipe',
        encoding: 'utf8',
        env: {
          ...expected,
          VX_XCODE_FIRST_LOG: paths[0],
          VX_XCODE_SECOND_LOG: paths[1]
        }
      })
    )
  }
  const pair = applePair(t)
  assert.deepEqual(
    verify(pair, ['verify-apple']),
    checkCloud(appleReview, pair)
  )
  assert.throws(() => verify(pair, []))
  assert.throws(() => verify(pairFor(t), ['verify-apple']))
  assert.throws(() => verify(pair, ['other']))
})

test('the iOS report must come from the same pre-build and match the selected mode', t => {
  const root = scratch(t)
  const project = join(root, 'vx/tools/native/xcode-cloud')
  const work = join(project, '.pilot')
  const built = join(root, 'Build/Products/Release/ConnectedTodos.app')
  mkdirSync(work, { recursive: true })
  mkdirSync(built, { recursive: true })
  writeFileSync(join(built, 'sample'), 'original Mac product')
  const values = {
    ...env,
    CI_PROJECT_FILE_PATH: join(project, 'ConnectedTodos.xcodeproj'),
    CI_PRIMARY_REPOSITORY_PATH: root,
    CI_DERIVED_DATA_PATH: root,
    VX_XCODE_INCLUDE_IOS: '1'
  }
  const [report, other] = applePair(t)
  report.reports.todos.payload = manifest(built)
  report.reports.todos.digest = proofDigest(report.reports.todos)
  for (const [name, entry] of Object.entries(report.reports))
    writeFileSync(join(work, name + '.json'), serializeReport(entry))
  const before = { ...values }
  delete before.CI_XCODEBUILD_EXIT_CODE
  assert.deepEqual(cloudContext(before), report.action)
  assert.throws(() => cloudAction(before))
  assert.throws(() => emit(values), /selection/)
  const file = join(work, 'ios.json')
  writeFileSync(file, serializeReport(other.ios))
  assert.throws(() => emit(values))
  writeFileSync(file, serializeReport(report.ios))
  assert.deepEqual(decodeLog(emit(values).join('\n')), report)
  assert.throws(
    () => emit({ ...values, VX_XCODE_INCLUDE_IOS: undefined }),
    /selection/
  )
  writeFileSync(file, JSON.stringify(report.ios))
  assert.throws(() => emit(values))
})

test('the pre-build script prepares the iOS target once per selected action and fails on a refused archive', t => {
  const script = readFileSync(
    resolve(
      import.meta.dirname,
      '../native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh'
    ),
    'utf8'
  )
  const start = script.indexOf('(\n  cd "$EXACT3"')
  assert(start > 0)
  const root = scratch(t)
  mkdirSync(join(root, 'vx/tools/native'), { recursive: true })
  writeFileSync(join(root, 'vx/tools/native/prepare-exact3-mac.sh'), 'exit 0\n')
  const commands = `set -eu
rustup(){ echo "rustup $*" >> "$TRACE"; }
cargo(){ echo "cargo $*" >> "$TRACE"; }
node(){ echo "\${ZERO_AR_DATE:-0} $*" >> "$TRACE"; if [[ "\${REJECT:-}" && "$1" == *ios-archive* ]]; then exit 9; fi; }
`
  const run = extra => {
    const trace = join(root, 'trace')
    writeFileSync(trace, '')
    execFileSync('bash', ['-c', commands + script.slice(start)], {
      env: {
        root,
        work: root,
        EXACT3: root,
        TRACE: trace,
        RUSTUP_TOOLCHAIN: '1.100.1',
        ...extra
      },
      stdio: 'pipe'
    })
    return readFileSync(trace, 'utf8').trim().split('\n')
  }
  const mac = [
    '0 vx/tools/release/exact3-mac.mjs todos',
    '0 vx/tools/release/exact3-mac.mjs notes',
    '0 vx/tools/release/exact3-mac.mjs crm'
  ]
  assert.deepEqual(run({}), mac)
  assert.deepEqual(run({ VX_XCODE_INCLUDE_IOS: '1' }), [
    'rustup target add --toolchain 1.100.1 aarch64-apple-ios',
    'cargo fetch --locked --target aarch64-apple-ios',
    ...mac,
    '1 vx/tools/release/ios-archive.mjs xcode-cloud'
  ])
  assert.throws(
    () => run({ VX_XCODE_INCLUDE_IOS: '1', REJECT: '1' }),
    e => e.status === 9
  )
})

test('stable Apple evidence requires the isolated CRM on both platforms and all twelve independent builds', t => {
  const pair = applePair(t)
  const scope = { ...appleReview, VX_STABLE_COHORT: '1' }
  assert.throws(() => checkCloud(scope, pair))
  for (const entry of pair) {
    const report = structuredClone(entry.reports.notes)
    report.product = 'crm'
    report.buildId = randomUUID()
    const input = scratch(t)
    stageCrm(input, 'macos')
    report.inputs = manifest(input)
    report.payload = report.payload.filter(
      r => !r.file.endsWith('ExactModules.json')
    )
    for (const row of report.payload)
      row.file = row.file.replace('VezhamNotes', 'VezhamCRM')
    report.digest = proofDigest(report)
    entry.reports.crm = report
    const device = structuredClone(entry.ios.products.notes)
    device.build.id = 'app.vezham.crm'
    device.build.inputs.source = hash('offline CRM')
    device.approval = hash('crm approval')
    device.build.uuid = '2FD32B17-AF2B-4E24-9781-2C5EBEEE304F'
    device.build.executable = 'Vezham CRM'
    device.build.payload = device.build.payload.filter(
      r => r.file !== 'ExactModules.json'
    )
    for (const row of device.build.payload)
      row.file = row.file.replace('Vezham Notes', 'Vezham CRM')
    device.digest = hash(JSON.stringify(device.build))
    entry.ios.compilations.crm = randomUUID()
    entry.ios.products.crm = device
  }
  const checked = checkCloud(scope, pair)
  assert.equal(checked.iosDigests.crm, pair[0].ios.products.crm.digest)
  assert.equal(checked.digests.crm, pair[0].reports.crm.digest)
  assert.throws(() => checkCloud(appleReview, pair))
  for (const change of [
    e => delete e.reports.crm,
    e => delete e.ios.products.crm,
    e => {
      e.ios.compilations.crm = pair[0].reports.todos.buildId
    },
    e => {
      e.ios.products.crm.build.id = 'app.vezham.crm.exact3.lab'
    },
    e => {
      e.reports.crm.inputs.push(e.reports.todos.inputs[0])
    }
  ]) {
    const altered = structuredClone(pair)
    change(altered[1])
    assert.throws(() => checkCloud(scope, altered))
  }
})
