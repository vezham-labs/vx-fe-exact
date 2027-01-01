import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

import { appleInfo } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { apps, hash } from '../native-kit/exact3-payload.mjs'
import { verifyApplePlan } from './apple-account.mjs'
import { serializeReport } from './exact3-evidence.mjs'
import { iosPair, productFiles, repoRun } from './exact3-mac-fixtures.mjs'
import { compareIos, compareSavedTodos } from './ios-evidence.mjs'
import {
  rehearsalSettings,
  verifyIosArchive,
  verifyWorkerPlans
} from './ios-rehearsal.mjs'

const manifest = name =>
  readFileSync(
    new URL('./ios-plans/' + name + '.plist', import.meta.url),
    'utf8'
  )
const device = {
  target: 'ios',
  sdk: 'device',
  profile: 'direct',
  build_mode: 'local-xcode',
  info_plist: appleInfo(rehearsalSettings),
  release: false,
  flavor: 'development',
  module_link: true,
  host: { engine: 'core', target: 'aarch64-apple-ios' },
  grants: ['module.local/todo-store'],
  plan_digest: 'a'.repeat(64),
  privacy_manifest: manifest('development')
}
const direct = {
  ...device,
  privacy_manifest: manifest('module-release'),
  state: 'blocked',
  distributable: false,
  module_link: false,
  host: null,
  release: true,
  flavor: 'release',
  blockers: [
    'Building an iOS release from source for this profile requires a per-app catalogue link on macOS with Xcode.'
  ],
  native_reasons: [{ kind: 'release_requires_catalogue_link' }],
  entitlements: '<plist version="1.0"/>'
}
test('only a missing catalogue link qualifies for a worker rehearsal', () => {
  verifyWorkerPlans('todos', device, direct)
  assert.throws(
    () => verifyApplePlan(direct, rehearsalSettings, 'ios', true),
    /blocked/
  )
  for (const patch of [
    { blockers: [] },
    { blockers: [...direct.blockers, 'grant refused'] },
    { state: 'prepared' },
    { distributable: true },
    { native_reasons: [] },
    { release: false },
    { module_link: true },
    { privacy_manifest: 'different' },
    { entitlements: '' },
    { grants: [] },
    { info_plist: {} },
    { plan_digest: 'b'.repeat(64) },
    { sdk: 'simulator' }
  ])
    assert.throws(() =>
      verifyWorkerPlans('todos', device, { ...direct, ...patch })
    )
  assert.throws(() =>
    verifyWorkerPlans(
      'todos',
      { ...device, host: { ...device.host, engine: 'other' } },
      direct
    )
  )
  assert.throws(() =>
    verifyWorkerPlans('todos', { ...device, module_link: false }, direct)
  )
})

test('iOS plan privacy reasons follow the host and the product grants independently', () => {
  const crm = {
    info_plist: {},
    grants: ['storage.persist'],
    module_link: false
  }
  const release = {
    ...direct,
    ...crm,
    privacy_manifest: manifest('storage-release')
  }
  const local = {
    ...device,
    ...crm,
    module_link: true,
    stampable: false,
    distributable: false,
    native_reasons: [
      { kind: 'ibex_runtime_unlinked' },
      { kind: 'app_data_source' }
    ]
  }
  for (const patch of [
    { module_link: false },
    {
      native_reasons: [...local.native_reasons, { kind: 'native_module_dir' }]
    },
    { grants: ['storage.persist', 'auth.redirect'] },
    { distributable: true }
  ]) {
    assert.throws(() =>
      verifyWorkerPlans('crm', { ...local, ...patch }, release)
    )
  }
  verifyWorkerPlans('crm', local, release)
  for (const [product, dev, blocked] of [
    ['crm', local, release],
    ['todos', device, direct]
  ]) {
    const check = (a, b) =>
      verifyWorkerPlans(
        product,
        { ...dev, privacy_manifest: a },
        { ...blocked, privacy_manifest: b }
      )
    const a = dev.privacy_manifest,
      b = blocked.privacy_manifest
    assert.throws(() => check(a, a), /release privacy/)
    assert.throws(() => check(b, b), /development privacy/)
    assert.throws(
      () => check(a.replace('35F9.1', 'changed'), b),
      /development privacy/
    )
    assert.throws(
      () => check(a, b.replace('<false/>', '<true/>')),
      /release privacy/
    )
    assert.throws(
      () =>
        check(
          a,
          product === 'crm' ? direct.privacy_manifest : release.privacy_manifest
        ),
      /release privacy/
    )
  }
})

test('Notes allows only its local module on both iOS plans', () => {
  const local = { info_plist: {}, grants: ['module.local/notebook'] }
  const development = { ...device, ...local }
  const release = { ...direct, ...local }
  verifyWorkerPlans('notes', development, release)
  assert.throws(() => verifyWorkerPlans('notes', device, direct))
  assert.throws(() => verifyWorkerPlans('todos', development, release))
  assert.throws(() => verifyWorkerPlans('other', development, release))
  for (const patch of [
    { info_plist: appleInfo(rehearsalSettings) },
    { grants: [...local.grants, 'auth.redirect'] },
    { grants: device.grants },
    { sdk: 'simulator' },
    { target: 'macos' }
  ])
    assert.throws(() =>
      verifyWorkerPlans(
        'notes',
        { ...development, ...patch },
        { ...release, ...patch }
      )
    )
})

test('an iOS Notes archive cannot inherit account settings, grants or modules', t => {
  const { metadata } = productFiles(t, 'notes')
  metadata.target = 'ios'
  const info = {
    CFBundleIdentifier: apps.notes.id,
    CFBundleExecutable: 'Vezham Notes',
    DTPlatformName: 'iphoneos',
    MinimumOSVersion: '17.0',
    UIDeviceFamily: [1, 2]
  }
  const verify = (patch, modules = metadata) =>
    verifyIosArchive('notes', { ...info, ...patch }, modules)
  verify({})
  verify({ CFBundleExecutable: apps.notes.executable })
  for (const patch of [
    { CFBundleIdentifier: apps.todos.id },
    { CFBundleExecutable: 'Connected Todos' },
    { CFBundleURLTypes: [{ CFBundleURLSchemes: [apps.todos.id] }] },
    { VxIssuer: rehearsalSettings.issuer },
    { VxKeychainGroup: apps.todos.id },
    { DTPlatformName: 'iphonesimulator' },
    { MinimumOSVersion: '16.0' },
    { UIDeviceFamily: [1] },
    { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } }
  ])
    assert.throws(() => verify(patch))
  const todos = productFiles(t, 'todos').metadata
  assert.throws(() => verify({}, { ...todos, target: 'ios' }))
  assert.throws(() =>
    verify(
      {},
      { ...metadata, grants: [{ kind: 'capability', name: 'auth.redirect' }] }
    )
  )
  metadata.surface.entries.pop()
  assert.throws(() => verify({}))
})

test('independent rehearsal jobs must match every application byte, mode, input and toolchain', t => {
  const pair = iosPair(t)
  const compare = rows => compareIos(repoRun.GITHUB_SHA, rows, repoRun)
  const { todos, notes } = pair[0].products
  const expected = { todos: todos.digest, notes: notes.digest }
  assert.deepEqual(compare(pair), expected)
  assert.deepEqual(compareIos(repoRun.GITHUB_SHA, pair), expected)
  assert.throws(() => compare([pair[0]]))
  assert.throws(() => compare(pair.toReversed()))
  assert.throws(() =>
    compareIos(repoRun.GITHUB_SHA, pair, {
      ...repoRun,
      GITHUB_RUN_ATTEMPT: '5'
    })
  )
  for (const patch of [
    { commit: 'f'.repeat(40) },
    { run: { ...pair[1].run, attempt: '1' } },
    { runner: pair[0].runner },
    { buildId: pair[0].buildId },
    { distributable: true },
    { kind: 'ios-worker-preflight' },
    { products: { todos } },
    { products: { notes } },
    { products: { todos, notes: todos } },
    { products: { notes, todos: notes } },
    { products: { todos, notes, other: todos } }
  ])
    assert.throws(() => compare([pair[0], { ...pair[1], ...patch }]))
  for (const mutate of [
    b => {
      b.inputs.source = hash('other')
    },
    b => {
      b.inputs.plan = hash('other classification')
    },
    b => {
      b.linkedPlan = hash('other linked plan')
      b.payload.find(row => row.file === 'hello.plan').sha256 = b.linkedPlan
    },
    b => {
      b.uuid = 'FFFFFFFF-1234-2222-1111-123456789011'
    },
    b => {
      b.toolchain.deviceSdk = '24D21'
    },
    b => {
      b.toolchain.cargoLock = hash('updated')
    },
    b => {
      b.payload[0].sha256 = hash('binary')
    },
    b => {
      b.payload[1].mode = 0o600
    },
    b => {
      b.payload.at(-1).sha256 = hash('other icon')
    }
  ]) {
    for (const product of ['todos', 'notes']) {
      const sample = structuredClone(pair[1])
      const record = sample.products[product]
      mutate(record.build)
      record.digest = hash(JSON.stringify(record.build))
      assert.throws(() => compare([pair[0], sample]), /differ/)
    }
  }
})

test('matching unsigned archives from separate runs cannot be combined offline', t => {
  const pair = iosPair(t)
  const second = pair[1]
  assert.deepEqual(pair[0].products.notes.build, second.products.notes.build)
  second.run.id += '1'
  assert.throws(() => compareIos(repoRun.GITHUB_SHA, pair))
})

test('the worker and archive must agree after UIKit selects native scrolling', t => {
  const pair = iosPair(t)
  for (const { build } of pair.map(sample => sample.products.todos)) {
    assert.notEqual(build.inputs.plan, build.linkedPlan)
    assert.equal(
      build.payload.find(row => row.file === 'hello.plan').sha256,
      build.linkedPlan
    )
  }
  compareIos(repoRun.GITHUB_SHA, pair)
  for (const sample of pair.map(row => row.products.todos)) {
    sample.build.payload.find(row => row.file === 'hello.plan').sha256 =
      sample.build.inputs.plan
    sample.digest = hash(JSON.stringify(sample.build))
  }
  assert.throws(() => compareIos(repoRun.GITHUB_SHA, pair))
})

test('two identical incomplete or substituted iOS products do not qualify', t => {
  const pair = iosPair(t)
  for (const mutate of [
    b => {
      b.payload.pop()
    },
    b => {
      b.payload[0].mode = 0o644
    },
    b => {
      b.linkedPlan = b.inputs.plan
    },
    b => {
      delete b.linkedPlan
    },
    b => {
      b.inputs.plan = ''
    },
    b => {
      b.inputs.privacy = hash('different')
    },
    b => {
      b.toolchain.exact = 'd'.repeat(40)
    },
    b => {
      b.payload.push({ ...b.payload[0], file: 'embedded.mobileprovision' })
    },
    b => {
      b.payload.push({ ...b.payload[0], file: '_CodeSignature/CodeResources' })
    },
    b => {
      b.payload.push(b.payload[1])
    }
  ]) {
    for (const product of ['todos', 'notes']) {
      const samples = structuredClone(pair)
      for (const sample of samples) {
        const record = sample.products[product]
        mutate(record.build)
        record.digest = hash(JSON.stringify(record.build))
      }
      assert.throws(() => compareIos(repoRun.GITHUB_SHA, samples))
    }
  }
})

test('both pilots must have complete, distinct receipts for one toolchain within each job', t => {
  const pair = iosPair(t)
  for (const mutate of [
    (notes, todos) => {
      notes.approval = todos.approval
    },
    (notes, todos) => {
      notes.build.uuid = todos.build.uuid
    },
    (notes, todos) => {
      notes.build.inputs.source = todos.build.inputs.source
    },
    notes => {
      notes.build.toolchain.deviceSdk = 'other'
    },
    notes => {
      notes.approval = ''
    },
    notes => {
      notes.symbols = ''
    },
    notes => {
      notes.build.executable = 'Connected Todos'
    },
    notes => {
      notes.build.id = apps.todos.id
    },
    notes => {
      notes.distributable = true
    }
  ]) {
    const invalid = structuredClone(pair)
    for (const {
      products: { notes, todos }
    } of invalid) {
      mutate(notes, todos)
      notes.digest = hash(JSON.stringify(notes.build))
    }
    assert.throws(() => compareIos(repoRun.GITHUB_SHA, invalid))
  }
  pair[1].products.notes.digest = hash('tamper')
  assert.throws(() => compareIos(repoRun.GITHUB_SHA, pair))
})

test('saved Todos-only reports can be replayed but never qualify as a two-app result', t => {
  const pair = iosPair(t)
  const old = pair.map(({ products, ...job }) => ({
    ...job,
    kind: 'unsigned-ios-rehearsal',
    ...products.todos
  }))
  const commit = repoRun.GITHUB_SHA
  assert.equal(compareSavedTodos(commit, old), old[0].digest)
  assert.throws(() => compareIos(commit, old))
  assert.throws(() => compareIos(commit, old, repoRun))
  assert.throws(() => compareSavedTodos(commit, pair))
  assert.throws(() => compareIos(commit, [old[0], pair[1]]))
  old[1].build.payload.pop()
  old[1].digest = hash(JSON.stringify(old[1].build))
  assert.throws(() => compareSavedTodos(commit, old))
})

test('the comparison command requires two successful jobs from this attempt and logs both digests', t => {
  const [first, second] = iosPair(t)
  const run = overrides =>
    execFileSync(process.execPath, ['ios-evidence.mjs', repoRun.GITHUB_SHA], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: 'pipe',
      env: {
        ...repoRun,
        GITHUB_ACTIONS: 'true',
        FIRST: JSON.stringify(first),
        SECOND: JSON.stringify(second),
        FIRST_STATUS: 'success',
        SECOND_STATUS: 'success',
        ...overrides
      }
    })
  const output = run({}).trim().split('\n')
  assert.deepEqual(output, [
    'Matched unsigned iOS todos ' +
      first.commit +
      ' ' +
      first.products.todos.digest,
    'Matched unsigned iOS notes ' +
      first.commit +
      ' ' +
      first.products.notes.digest,
    'first report SHA-256 ' + hash(serializeReport(first)),
    'second report SHA-256 ' + hash(serializeReport(second))
  ])
  for (const patch of [
    { FIRST_STATUS: 'failure' },
    { SECOND_STATUS: 'skipped' },
    { GITHUB_RUN_ATTEMPT: repoRun.GITHUB_RUN_ATTEMPT + '0' },
    {
      SECOND: JSON.stringify({
        ...second,
        products: { todos: second.products.todos }
      })
    }
  ])
    assert.throws(() => run(patch))
  for (const report of [first, second])
    for (const record of Object.values(report.products)) {
      delete record.build.toolchain.hostArch
      record.digest = hash(JSON.stringify(record.build))
    }
  assert.throws(() => run({}), /compiler architecture/)
})

test('only manual timeline jobs can build the unsigned pilot pairs and retain two reports', () => {
  const workflow = name => {
    const raw = readFileSync(
      new URL(
        '../../../.github/workflows/exact3-ios-' + name + '.yml',
        import.meta.url
      ),
      'utf8'
    )
    assert.doesNotMatch(raw, /secrets\.|write-all|id-token|pull_request/)
    const document = parse(raw)
    assert.deepEqual(document.permissions, { contents: 'read' })
    for (const job of Object.values(document.jobs))
      for (const step of job.steps ?? []) {
        if (step.uses) assert.match(step.uses, /@[a-f0-9]{40}$/)
        if (step.uses?.startsWith('actions/checkout'))
          assert.equal(step.with['persist-credentials'], false)
      }
    return document
  }
  const driver = workflow('rehearsal')
  assert.deepEqual(Object.keys(driver.on), ['workflow_dispatch'])
  assert.deepEqual(Object.keys(driver.on.workflow_dispatch.inputs), [
    'use_intel',
    'commit'
  ])
  assert.equal(driver.on.workflow_dispatch.inputs.use_intel.default, false)
  assert.equal(driver.jobs.first.needs, undefined)
  assert.equal(driver.jobs.second.needs, 'first')
  assert.equal(driver.jobs.second.if, undefined)
  for (const slot of ['first', 'second']) {
    const call = driver.jobs[slot]
    assert.equal(call.uses, './.github/workflows/exact3-ios-sample.yml')
    assert.deepEqual(call.with, {
      slot,
      commit: '${{ inputs.commit }}',
      use_intel: '${{ inputs.use_intel }}'
    })
  }
  const compare = driver.jobs.compare
  assert.equal(compare.if, 'always()')
  assert.deepEqual(compare.needs, ['first', 'second'])
  assert.equal(
    compare.steps.at(-1).run,
    'node vx/tools/release/ios-evidence.mjs "$GITHUB_SHA"'
  )
  const child = workflow('sample')
  assert.deepEqual(Object.keys(child.on), ['workflow_call'])
  const { sample } = child.jobs
  assert.match(sample.if, /github\.ref == 'refs\/heads\/timeline'/)
  assert.match(sample.if, /github\.sha == inputs\.commit/)
  assert.equal(sample.env.VX_TARGET, 'ios-device')
  assert.equal(
    sample['runs-on'],
    "${{ inputs.use_intel && 'macos-26-intel' || 'macos-26' }}"
  )
  assert.equal(
    sample.env.VX_IOS_HOST_ARCH,
    "${{ inputs.use_intel && 'x64' || 'arm64' }}"
  )
  assert.deepEqual(
    sample.steps.filter(s => s.run).map(s => s.run),
    [
      'bash vx/tools/native/prepare-exact3-lab.sh',
      'node vx/tools/release/ios-archive.mjs archive'
    ]
  )
  const archive = sample.steps.find(s => s.id === 'build')
  assert.equal(archive.run, 'node vx/tools/release/ios-archive.mjs archive')
  assert.equal(archive.env.ZERO_AR_DATE, '1')
  const uploads = sample.steps.filter(s =>
    s.uses?.startsWith('actions/upload-artifact')
  )
  assert.equal(uploads.length, 1)
  assert.equal(
    uploads[0].with.path,
    '${{ runner.temp }}/ios-${{ inputs.slot }}.json'
  )
})
