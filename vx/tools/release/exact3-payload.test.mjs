import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

import { stageConnected, stageNotes } from '../native/exact3-stage.mjs'
import {
  apps,
  hash,
  manifest,
  proofDigest,
  verifyBuild,
  verifyLinkerStamp
} from './exact3-payload.mjs'

const root = resolve(import.meta.dirname, '../../..')
const scratch = t => {
  const dir = mkdtempSync(join(tmpdir(), 'mac-release-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const productFiles = (t, product) => {
  const output = scratch(t)
  const { id, executable, provider, operations } = apps[product]
  const bundle = join(output, executable + '.app')
  const file = part => join(bundle, 'Contents', part)
  const plan = hash('plan')
  const symbols = join(
    output,
    executable + '-' + plan.slice(0, 12) + '.dSYM.zip'
  )
  const report = {
    verb: 'build',
    verdict: 'pass',
    exit_code: 0,
    findings: [],
    result: {
      target: 'macos',
      profile: 'direct',
      flavor: 'release',
      release: true,
      signed: false,
      distributable: false,
      notarized: false,
      build_mode: 'local-xcode',
      plan_digest: plan,
      bundle,
      dsym_archive: symbols
    }
  }
  mkdirSync(file('MacOS'), { recursive: true })
  mkdirSync(file('Resources'))
  const exe = file('MacOS/' + executable)
  writeFileSync(file('Info.plist'), 'info')
  writeFileSync(exe, 'executable bytes', { mode: 0o755 })
  writeFileSync(file('Resources/plan.bin'), 'plan')
  writeFileSync(file('Resources/app.ibc'), 'compiled')
  writeFileSync(symbols, 'debug')
  const metadata = {
    target: 'macos',
    grants: [],
    implementations: { [provider]: hash('source') },
    surface: {
      artifact_id: id,
      artifact_kind: 'main-executable',
      entries: operations.map(symbol_name => ({
        symbol_name,
        provider: 'default',
        package_id: provider,
        symbol_kind: 'operation'
      }))
    }
  }
  const save = () =>
    writeFileSync(file('Resources/ExactModules.json'), JSON.stringify(metadata))
  save()
  return {
    report,
    file,
    output,
    exe,
    metadata,
    save,
    check: () => verifyBuild(product, output, report)
  }
}

for (const product of ['notes', 'todos']) {
  test(product + ' stages fresh Mac source without a preview adapter', t => {
    const dir = scratch(t)
    if (product === 'notes') stageNotes(dir, false)
    else stageConnected(dir)
    const app = JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8'))
    assert.equal(app.app.id, apps[product].id)
    assert.deepEqual(app.packages, [apps[product].provider])
    assert.doesNotMatch(readFileSync(join(dir, 'app.ts'), 'utf8'), /@vx\//)
    assert.equal(manifest(dir).length, 8)
    const source =
      product === 'todos'
        ? ['connected.ts', 'connected.ts']
        : ['index.ts', 'notes.ts']
    assert.deepEqual(
      readFileSync(join(dir, source[1])),
      readFileSync(
        join(root, 'packages/vx/products', product, 'src', source[0])
      )
    )
  })
  test(product + ' rejects an incomplete, signed, or development build', t => {
    const { report, output, check, file } = productFiles(t, product)
    assert.equal(check().length, 5)
    for (const invalid of [
      { release: false },
      { flavor: 'development' },
      { signed: true },
      { target: 'ios' },
      { notarized: true },
      { bundle: output },
      { plan_digest: hash('wrong') }
    ]) {
      assert.throws(() =>
        verifyBuild(product, output, {
          ...report,
          result: { ...report.result, ...invalid }
        })
      )
    }
    assert.throws(() =>
      verifyBuild(product, output, { ...report, findings: [{}] })
    )
    writeFileSync(file('Resources/app.ibc'), '')
    assert.throws(check, /Missing or empty/)
    writeFileSync(file('Resources/app.ibc'), 'compiled')
    writeFileSync(file('Resources/plan.bin'), 'changed')
    assert.throws(check)
  })
}

test('rejects unexpected grants, module changes and symbolic links', t => {
  const { metadata, save, check, file } = productFiles(t, 'notes')
  metadata.grants.push('remote')
  save()
  assert.throws(check)
  metadata.grants = []
  const first = metadata.surface.entries[0]
  first.symbol_name = 'extra'
  save()
  assert.throws(check)
  first.symbol_name = 'readBook'
  save()
  check()
  symlinkSync(file('Info.plist'), file('Resources/Alias'))
  assert.throws(check, /symbolic link/)
})

test('app content, permissions, toolchain, inputs and revision all affect the proof', t => {
  const { exe, check, report, file } = productFiles(t, 'todos')
  const values = {
    product: 'todos',
    commit: 'a'.repeat(40),
    toolchain: { sdk: 'SDK', rust: 'rustc' },
    inputs: [hash('input')]
  }
  const stamp = (changes = {}) =>
    proofDigest({ ...values, payload: check(), ...changes })
  const initial = stamp()
  assert.equal(stamp({ toolchain: { rust: 'rustc', sdk: 'SDK' } }), initial)
  for (const change of [
    { toolchain: { sdk: 'other', rust: 'rustc' } },
    { inputs: [hash('new')] },
    { commit: 'b'.repeat(40) }
  ])
    assert.notEqual(stamp(change), initial)
  writeFileSync(report.result.dsym_archive, 'different archive time')
  assert.equal(stamp(), initial)
  chmodSync(exe, 0o700)
  assert.notEqual(stamp(), initial)
  chmodSync(exe, 0o755)
  writeFileSync(exe, 'changed executable')
  assert.notEqual(stamp(), initial)
  writeFileSync(exe, 'executable bytes')
  assert.equal(stamp(), initial)
  writeFileSync(file('Resources/extra'), 'more data')
  assert.notEqual(stamp(), initial)
})

test('two independent read-only jobs must return matching complete reports', t => {
  const workflow = name =>
    parse(
      readFileSync(
        join(root, '.github/workflows/exact3-mac-' + name + '.yml'),
        'utf8'
      )
    )
  const parent = workflow('compare')
  const child = workflow('sample')
  assert.deepEqual(Object.keys(parent.on), ['workflow_dispatch'])
  assert.deepEqual(Object.keys(child.on), ['workflow_call'])
  for (const job of [parent, child])
    assert.deepEqual(job.permissions, { contents: 'read' })
  for (const job of [parent.jobs.first, parent.jobs.second]) {
    assert.equal(job.uses, './.github/workflows/exact3-mac-sample.yml')
    assert.equal(job.secrets, undefined)
    assert.equal(job.with.product, parent.jobs.first.with.product)
    assert.equal(job.with.commit, '${{ inputs.commit }}')
    assert.equal(job.with.product, '${{ inputs.product }}')
  }
  const { sample } = child.jobs
  assert.match(sample.if, /github.sha == inputs.commit/)
  assert.match(sample.if, /refs\/heads\/timeline/)
  const checkout = sample.steps.find(s => s.with?.repository === 'expo/exact')
  const pin = checkout.with.ref
  assert.match(pin, /^[0-9a-f]{40}$/)
  assert(
    readFileSync(join(root, 'vx/tools/native/exact3.mjs'), 'utf8').includes(pin)
  )
  for (const step of sample.steps) {
    if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/)
    if (step.run)
      assert.equal(
        spawnSync('/bin/bash', ['--noprofile', '--norc', '-n', '-c', step.run])
          .status,
        0
      )
  }
  const { compare } = parent.jobs
  assert.deepEqual(compare.needs, ['first', 'second'])
  assert.equal(compare.if, 'always()')
  const file = join(scratch(t), 'report')
  const digest = 'd'.repeat(64)
  const run = changes =>
    spawnSync(
      '/bin/bash',
      ['--noprofile', '--norc', '-c', compare.steps[0].run],
      {
        env: {
          GITHUB_STEP_SUMMARY: file,
          FIRST_STATUS: 'success',
          SECOND_STATUS: 'success',
          FIRST: digest,
          SECOND: digest,
          ...changes
        }
      }
    ).status
  for (const bad of [
    { FIRST: '' },
    { SECOND: 'a'.repeat(64) },
    { FIRST_STATUS: 'skipped' },
    { SECOND_STATUS: 'failure' },
    { FIRST: 'no', SECOND: 'no' }
  ])
    assert.notEqual(run(bad), 0)
  assert.equal(run({}), 0)
  assert.match(readFileSync(file, 'utf8'), new RegExp(digest))
})

test('only accepts the Apple silicon linker stamp without a signing team', () => {
  const stamp =
    'CodeDirectory v=20400 size=330376 flags=0x20002(adhoc,linker-signed) hashes=10321+0 location=embedded\nSignature=adhoc\nTeamIdentifier=not set\n'
  verifyLinkerStamp(stamp)
  for (const bad of [
    stamp.replace('not set', 'OTHER'),
    stamp + 'Authority=Developer ID',
    stamp.replace('0x20002(adhoc,linker-signed)', '0x2(adhoc)'),
    stamp.replace('Signature=adhoc', 'Signature size=25'),
    ''
  ])
    assert.throws(() => verifyLinkerStamp(bad))
})

test('stage the same guarded Todo delete action for the Mac swipe and both buttons', t => {
  const view = web => {
    const dir = scratch(t)
    stageConnected(dir, web)
    return readFileSync(join(dir, 'app.contract'), 'utf8')
  }
  const action =
    'change(task.id, task.version, task.operation, true, task.done) disabled=(task.locked || busy)'
  const browser = view(true)
  const mac = view(false)
  assert(browser.includes('button "Delete" press=' + action))
  assert(!browser.includes(' delete='))
  assert.equal(mac.replace(' delete=' + action, ''), browser)
  assert.notEqual(mac, browser)
})
