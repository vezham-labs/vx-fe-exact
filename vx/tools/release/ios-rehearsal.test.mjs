import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

import { appleInfo } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { verifyApplePlan } from './apple-account.mjs'
import { iosPair, repoRun } from './exact3-mac-fixtures.mjs'
import { hash } from './exact3-payload.mjs'
import { compareIos } from './ios-evidence.mjs'
import { rehearsalSettings, verifyWorkerPlans } from './ios-rehearsal.mjs'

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
  privacy_manifest: '<plist version="1.0"/>'
}
const direct = {
  ...device,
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
  verifyWorkerPlans(device, direct)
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
    assert.throws(() => verifyWorkerPlans(device, { ...direct, ...patch }))
  assert.throws(() =>
    verifyWorkerPlans(
      { ...device, host: { ...device.host, engine: 'other' } },
      direct
    )
  )
  assert.throws(() =>
    verifyWorkerPlans({ ...device, module_link: false }, direct)
  )
})

test('independent rehearsal jobs must match every application byte, mode, input and toolchain', t => {
  const pair = iosPair(t)
  const compare = rows => compareIos(repoRun.GITHUB_SHA, rows, repoRun)
  assert.equal(compare(pair), pair[0].digest)
  assert.equal(compareIos(repoRun.GITHUB_SHA, pair), pair[0].digest)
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
    { approval: '' },
    { symbols: '' },
    { digest: hash('tamper') }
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
    const sample = structuredClone(pair[1])
    mutate(sample.build)
    sample.digest = hash(JSON.stringify(sample.build))
    assert.throws(() => compare([pair[0], sample]), /differ/)
  }
})

test('matching unsigned archives from separate runs cannot be combined offline', t => {
  const pair = iosPair(t)
  const second = pair[1]
  assert.equal(pair[0].digest, second.digest)
  second.run.id += '1'
  assert.throws(() => compareIos(repoRun.GITHUB_SHA, pair))
})

test('the worker and archive must agree after UIKit selects native scrolling', t => {
  const pair = iosPair(t)
  for (const { build } of pair) {
    assert.notEqual(build.inputs.plan, build.linkedPlan)
    assert.equal(
      build.payload.find(row => row.file === 'hello.plan').sha256,
      build.linkedPlan
    )
  }
  compareIos(repoRun.GITHUB_SHA, pair)
  for (const sample of pair) {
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
    const samples = structuredClone(pair)
    for (const sample of samples) {
      mutate(sample.build)
      sample.digest = hash(JSON.stringify(sample.build))
    }
    assert.throws(() => compareIos(repoRun.GITHUB_SHA, samples))
  }
})

test('only manual timeline jobs can build two unsigned archives and retain the two reports', () => {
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
