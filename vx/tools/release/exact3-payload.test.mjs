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

import {
  checkControls,
  stageConnected,
  stageNotes
} from '../native/exact3-stage.mjs'
import {
  archiveOptions,
  openRollback,
  replayResult,
  saveRollback
} from './exact3-archive.mjs'
import { compare, runInfo, serializeReport } from './exact3-evidence.mjs'
import {
  apps,
  hash,
  manifest,
  proofDigest,
  verifyBuild,
  verifyLinkerStamp,
  verifyNativeModules
} from './exact3-payload.mjs'
import { verifyNotesLaunches } from './exact3-probes.mjs'
import { withRecoveryCopy } from './exact3-recovery.mjs'
import { copyForRecovery } from './exact3-work.mjs'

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
        slice: 'core',
        target_schema_digest: hash('schema'),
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
    if (product === 'notes') stageNotes(dir)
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

const repoRun = {
  GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact',
  GITHUB_REF: 'refs/heads/timeline',
  GITHUB_RUN_ID: '4123456',
  GITHUB_RUN_ATTEMPT: '3',
  GITHUB_SHA: 'b'.repeat(40)
}

const builds = {
  first: 'fcfb9348-69da-42b4-9ff1-8e833829085a',
  second: '2e5aa2f1-faf2-45e6-b854-e822438b3009'
}
const fromBuild = (report, slot) => ({
  ...report,
  buildId: builds[slot]
})

const sampleReport = (t, product) => {
  const dir = scratch(t)
  if (product === 'notes') stageNotes(dir)
  else stageConnected(dir)
  const toolchain = {
    exact: 'c'.repeat(40),
    sdk: 'SDK',
    node: 'Node',
    xcode: 'Xcode',
    swift: 'Swift',
    mac: 'Darwin',
    rust: 'Rust',
    cargo: 'Cargo',
    bun: 'Bun',
    esbuild: 'esbuild',
    typescript: 'TypeScript',
    standardLock: hash('std'),
    cargoLock: hash('rust'),
    bunLock: hash('bun'),
    pnpmLock: hash('pnpm'),
    typescriptDigest: hash('ts'),
    esbuildDigest: hash('es')
  }
  const record = {
    product,
    commit: repoRun.GITHUB_SHA,
    toolchain,
    inputs: manifest(dir),
    payload: productFiles(t, product).check(),
    symbolUuid: '593644CF-69CC-3ED0-A18D-851D2F25507F',
    symbols: hash('symbols')
  }
  return { ...record, digest: proofDigest(record) }
}

test('verify both saved report bodies and their workflow attempt independently of the unsigned digest', t => {
  for (const product of ['notes', 'todos']) {
    const local = sampleReport(t, product)
    const commit = local.commit
    const first = {
      ...fromBuild(local, 'first'),
      run: runInfo(repoRun, 'first', commit)
    }
    const second = {
      ...fromBuild(local, 'second'),
      run: runInfo(repoRun, 'second', commit),
      symbols: hash('second dSYM')
    }
    const check = (a, b, env) => compare(product, commit, a, b, env)
    assert.equal(check(first, second, repoRun), local.digest)
    assert.equal(check(first, second), local.digest)
    assert.throws(() => check(local, structuredClone(local)), /separate builds/)
    const previous = { ...local, symbolUuid: undefined }
    assert.equal(
      check(previous, { ...previous, symbols: hash('legacy dSYM') }),
      local.digest
    )
    assert.throws(() =>
      check(
        { ...first, symbolUuid: undefined },
        { ...second, symbolUuid: undefined },
        repoRun
      )
    )
    assert.throws(() => check(first, first))
    assert.throws(() => check(first, local))
    assert.throws(() => check(local, local, repoRun))
    for (const patch of [
      { GITHUB_SHA: '0'.repeat(40) },
      { GITHUB_REPOSITORY: 'different' },
      { GITHUB_RUN_ATTEMPT: '4' },
      { GITHUB_RUN_ID: '712' },
      { GITHUB_REF: 'refs/heads/other' }
    ])
      assert.throws(() => check(first, second, { ...repoRun, ...patch }))
    for (const patch of [
      { symbols: '' },
      { buildId: first.buildId },
      { buildId: undefined },
      { symbolUuid: undefined },
      { symbolUuid: '093644CF-69CC-3ED0-A18D-851D2F25507F' },
      { digest: hash('different') },
      { inputs: [] },
      { toolchain: { ...local.toolchain, sdk: 'changed' } },
      { payload: local.payload.slice(1) },
      { run: { ...second.run, attempt: '2' } }
    ])
      assert.throws(() => check(first, { ...second, ...patch }))
    const change = structuredClone(second)
    change.payload[0].sha256 = hash('changed')
    change.digest = proofDigest(change)
    assert.throws(() => check(first, change))
    for (const section of ['inputs', 'payload']) {
      for (const { file } of local[section]) {
        const incomplete = structuredClone(local)
        incomplete[section] = incomplete[section].filter(
          item => item.file !== file
        )
        incomplete.digest = proofDigest(incomplete)
        assert.throws(() => check(incomplete, incomplete), /Missing or empty/)
      }
    }
    const invalid = structuredClone(local)
    invalid.payload.find(item => item.file.includes('/MacOS/')).mode = 0o644
    invalid.digest = proofDigest(invalid)
    assert.throws(() => check(invalid, invalid), /Missing executable bit/)
  }
})

test('local samples need distinct build IDs even if the symbols or test details differ', t => {
  const base = sampleReport(t, 'todos')
  const check = (a, b) => compare('todos', base.commit, a, b)
  const first = fromBuild(base, 'first')
  const second = fromBuild(base, 'second')
  assert.equal(check(first, second), base.digest)
  assert.throws(
    () => check(first, { ...first, symbols: hash('different ZIP') }),
    /separate builds/
  )
  for (const buildId of [
    undefined,
    null,
    '',
    builds.second.toUpperCase(),
    'abc',
    123
  ]) {
    assert.throws(() => check(first, { ...second, buildId }))
    assert.throws(() => check({ ...first, buildId }, second))
  }
  assert.throws(() => check(first, base))
  assert.throws(() => check(base, second))
  assert.throws(() =>
    check(
      { ...first, symbolUuid: undefined },
      { ...second, symbolUuid: undefined }
    )
  )
})

test('local comparison requires separate unmodified report files for the requested release', t => {
  const dir = scratch(t)
  const a = join(dir, 'first.json')
  const b = join(dir, 'second.json')
  const data = sampleReport(t, 'todos')
  const run = (product, commit, other) =>
    spawnSync(
      process.execPath,
      [
        join(import.meta.dirname, 'exact3-evidence.mjs'),
        product,
        commit,
        a,
        other
      ],
      { encoding: 'utf8', env: { GITHUB_ACTIONS: 'false' } }
    )
  writeFileSync(a, serializeReport(data))
  writeFileSync(b, serializeReport(data))
  assert.notEqual(run('todos', data.commit, b).status, 0)
  writeFileSync(b, serializeReport({ ...data, symbols: hash('second dSYM') }))
  const old = run('todos', data.commit, b)
  assert.equal(old.status, 0, old.stderr)
  assert.match(old.stdout, /Archived/)
  writeFileSync(a, serializeReport(fromBuild(data, 'first')))
  writeFileSync(b, readFileSync(a))
  assert.notEqual(run('todos', data.commit, b).status, 0)
  writeFileSync(b, serializeReport(fromBuild(data, 'second')))
  assert.notEqual(run('todos', data.commit, a).status, 0)
  assert.notEqual(run('notes', data.commit, b).status, 0)
  assert.notEqual(run('todos', 'f'.repeat(40), b).status, 0)
  const good = run('todos', data.commit, b)
  assert.equal(good.status, 0, good.stderr)
  assert(good.stdout.includes(data.digest))
  assert(good.stdout.includes(hash(readFileSync(b))))
  for (const id of Object.values(builds)) assert(good.stdout.includes(id))
  writeFileSync(b, JSON.stringify(fromBuild(data, 'second')))
  assert.notEqual(run('todos', data.commit, b).status, 0)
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
  for (const step of [...sample.steps, ...parent.jobs.compare.steps]) {
    if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/)
    if (step.run)
      assert.equal(
        spawnSync('/bin/bash', ['--noprofile', '--norc', '-n', '-c', step.run])
          .status,
        0
      )
  }
  const { compare: job } = parent.jobs
  assert.deepEqual(job.needs, ['first', 'second'])
  assert.equal(job.if, 'always()')
  for (const slot of ['first', 'second'])
    assert.equal(parent.jobs[slot].with.slot, slot)
  assert.equal(
    child.on.workflow_call.outputs.report.value,
    '${{ jobs.sample.outputs.report }}'
  )
  assert.equal(sample.outputs.report, '${{ steps.proof.outputs.report }}')
  const worker = sample.steps.find(step => step.id === 'proof')
  const upload = sample.steps.at(-1)
  assert.match(upload.uses, /^actions\/upload-artifact@/)
  assert.equal(upload.with.path, worker.env.VX_MAC_REPORT)
  assert.equal(
    upload.with.path,
    '${{ runner.temp }}/exact3-${{ inputs.slot }}.json'
  )
  assert.equal(upload.with['if-no-files-found'], 'error')
  assert(upload.with.name.includes('${{ inputs.slot }}'))
  assert(upload.with.name.includes('${{ github.run_attempt }}'))
  const step = job.steps.at(-1)
  const file = join(scratch(t), 'comparison')
  const data = sampleReport(t, 'todos')
  const record = (slot, patch = {}) =>
    JSON.stringify({
      ...fromBuild(data, slot),
      run: runInfo(repoRun, slot, data.commit),
      ...patch
    })
  assert.equal(step.env.FIRST, '${{ needs.first.outputs.report }}')
  assert.equal(step.env.SECOND, '${{ needs.second.outputs.report }}')
  const run = changes =>
    spawnSync('/bin/bash', ['--noprofile', '--norc', '-c', step.run], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...repoRun,
        PATH: process.env.PATH,
        GITHUB_ACTIONS: 'true',
        GITHUB_STEP_SUMMARY: file,
        PRODUCT: data.product,
        COMMIT: data.commit,
        FIRST_STATUS: 'success',
        SECOND_STATUS: 'success',
        FIRST: record('first'),
        SECOND: record('second'),
        ...changes
      }
    })
  for (const bad of [
    { FIRST: '' },
    { SECOND: record('first') },
    { SECOND: record('second', { buildId: builds.first }) },
    {
      FIRST: record('first', { buildId: undefined }),
      SECOND: record('second', {
        buildId: undefined,
        symbols: hash('another archive')
      })
    },
    { FIRST_STATUS: 'skipped' },
    { SECOND_STATUS: 'failure' },
    { FIRST: 'no', SECOND: 'no' },
    { GITHUB_RUN_ATTEMPT: '4' },
    { SECOND: record('second', { payload: [] }) },
    {
      SECOND: record('second', {
        run: { ...JSON.parse(record('second')).run, attempt: '2' }
      })
    }
  ])
    assert.notEqual(run(bad).status, 0)
  const good = run({})
  assert.equal(good.status, 0, good.stderr)
  const result = readFileSync(file, 'utf8')
  assert(result.includes(data.digest))
  for (const slot of ['first', 'second'])
    assert(result.includes(hash(serializeReport(JSON.parse(record(slot))))))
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
    stageConnected(dir, web ? 'web' : 'macos')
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

test('a restrictive calling mask preserves every mode in the private rollback copy', t => {
  const { report, check, exe, file } = productFiles(t, 'todos')
  chmodSync(exe, 0o755)
  chmodSync(file('Info.plist'), 0o644)
  const expected = check()
  const dir = scratch(t)
  const copy = join(dir, 'ConnectedTodos.app')
  const saved = process.umask(0o077)
  try {
    copyForRecovery(report.result.bundle, copy, expected)
    assert.deepEqual(manifest(copy), expected)
    assert.equal(process.umask(), 0o077)
    chmodSync(exe, 0o700)
    assert.throws(() =>
      copyForRecovery(report.result.bundle, join(dir, 'bad'), expected)
    )
    assert.equal(process.umask(), 0o077)
  } finally {
    process.umask(saved)
  }
})

const noteProbes = () => {
  const labels =
    'read-only compact first-save upgrade resume skipped future foreign ordinary-revision create trash restore'.split(
      ' '
    )
  const sizes = [3, 9, 8, 8, 5, 8, 3, 3, 3, 9, 5, 9]
  return labels.map((label, i) => ({ label, steps: sizes[i] }))
}
const todoProbes = () => {
  const names =
    'foreign-table ordinary-scope trailing-data invalid-utf8 duplicate-operation upgraded lost retry complete upload delete-stale conflict keep-shared save-offline offline-restart resume restart north-offline invalid-proof switch south denied-403 denied-401 deadline unconfirmed locked resume restart browser-resume browser-restart'
  const steps = [
    3, 3, 3, 3, 3, 3, 5, 5, 4, 5, 4, 5, 4, 5, 5, 5, 5, 11, 4, 12, 11, 7, 7, 6,
    7, 3, 7, 7, 7, 7
  ]
  return names
    .split(' ')
    .map((label, i) => ({ label, signed: i >= 17, steps: steps[i] }))
}

test('Notes requires all recovery probes in order, including the failed first save', () => {
  const rows = noteProbes()
  assert.equal(verifyNotesLaunches(rows), 73)
  for (const invalid of [
    rows.slice(1),
    rows.toReversed(),
    rows.with(2, rows[1]),
    rows.with(-1, { label: 'restore', steps: 0 })
  ])
    assert.throws(() => verifyNotesLaunches(invalid))
})

const archived = (t, product) => {
  const proof = fromBuild(sampleReport(t, product), 'first')
  const todo = product === 'todos'
  const rollback = {
    restore: hash('restore'),
    ...(todo ? { api: hash('api'), suite: 'integrity' } : {}),
    steps: todo ? 166 : 73,
    launches: todo ? todoProbes() : noteProbes()
  }
  proof.rollback = rollback
  const current = {
    inputs: proof.inputs,
    toolchain: proof.toolchain,
    restore: rollback.restore,
    api: rollback.api
  }
  const source = productFiles(t, product)
  const dir = join(scratch(t), 'archive')
  return { proof, current, dir, bundle: source.report.result.bundle }
}

test('retain only a verified local rollback and require its separately supplied digest before use', t => {
  for (const product of ['todos', 'notes']) {
    const { proof, current, dir, bundle } = archived(t, product)
    const action = '--replay'
    const write = { VX_MAC_ARCHIVE: dir }
    assert.equal(archiveOptions({}, '--rollback'), undefined)
    assert.equal(archiveOptions(write, '--rollback').dir, dir)
    assert.throws(() => archiveOptions(write, action))
    assert.throws(() => archiveOptions(write, '--measure'))
    assert.throws(() =>
      archiveOptions({ ...write, GITHUB_ACTIONS: 'true' }, '--rollback')
    )
    const expected = saveRollback(dir, bundle, proof)
    const config = { ...write, VX_MAC_ARCHIVE_SHA256: expected }
    assert.throws(() => archiveOptions(config, '--rollback'))
    assert.throws(() => archiveOptions(write, action))
    assert.throws(() =>
      archiveOptions({ ...config, GITHUB_ACTIONS: 'true' }, action)
    )
    assert.throws(() => saveRollback(dir, bundle, proof))
    const selected = archiveOptions(config, action)
    const load = (change = {}) =>
      openRollback(selected, product, { ...current, ...change })
    const copy = load()
    assert.deepEqual(copy.proof, proof)
    assert.notEqual(copy.bundle, bundle)
    assert.deepEqual(manifest(copy.bundle), proof.payload)
    assert.throws(
      () =>
        openRollback(
          { ...selected, expected: hash('other') },
          product,
          current
        ),
      /SHA-256/
    )
    assert.throws(() =>
      openRollback(selected, product === 'todos' ? 'notes' : 'todos', current)
    )
    assert.throws(
      () => load({ inputs: current.inputs.slice(1) }),
      /inputs changed/
    )
    assert.throws(
      () => load({ toolchain: { ...proof.toolchain, node: 'different' } }),
      /toolchain changed/
    )
    assert.throws(() => load({ restore: hash('mismatch') }), /Restore client/)
    assert.throws(() => load({ api: hash('mismatch') }), /Go fixture/)
    writeFileSync(join(copy.bundle, 'Contents/Resources/plan.bin'), 'changed')
    assert.throws(() => load(), /payload changed/)
    writeFileSync(join(dir, 'rollback.json'), serializeReport(proof) + ' ')
    assert.throws(() => load(), /SHA-256/)
  }
})

test('a replay must exercise the entire previous sequence and cannot count as an independent build', t => {
  for (const product of ['todos', 'notes']) {
    const { proof, dir, bundle } = archived(t, product)
    const { rollback } = proof
    const replay = replayResult(
      proof,
      'd'.repeat(40),
      structuredClone(rollback)
    )
    assert.equal(replay.originalBuildId, proof.buildId)
    assert.equal(replay.rollbackFile, hash(serializeReport(proof)))
    assert(!Object.hasOwn(replay, 'buildId'))
    assert.throws(() => compare(product, proof.commit, proof, replay))
    assert.throws(
      () => replayResult(proof, proof.commit, { ...rollback, steps: 1 }),
      /Recovery changed/
    )
    for (const change of [
      { run: repoRun },
      { rollback: undefined },
      { symbolUuid: undefined },
      { performance: {} },
      { rollback: { ...rollback, launches: rollback.launches.slice(1) } }
    ])
      assert.throws(() => saveRollback(dir, bundle, { ...proof, ...change }))
    writeFileSync(join(bundle, 'Contents/Resources/plan.bin'), 'changed')
    assert.throws(() => saveRollback(dir, bundle, proof))
    assert.equal(archiveOptions({ VX_MAC_ARCHIVE: dir }, '--rollback').dir, dir)
  }
})

test('Nx replays run locally with caching and concurrent app execution disabled', () => {
  for (const product of ['todos', 'notes']) {
    const p = JSON.parse(
      readFileSync(join(root, 'apps', product + '-native', 'package.json'))
    )
    const target = 'replay-exact3-release-rollback'
    assert.deepEqual(p.nx.targets[target], { cache: false, parallelism: false })
    assert.equal(
      p.scripts[target],
      'node ../../vx/tools/release/exact3-mac.mjs ' + product + ' --replay'
    )
  }
})

test('reject mixed, incomplete or inconsistent local rollback evidence for matching apps', t => {
  for (const product of ['notes', 'todos']) {
    const proof = sampleReport(t, product)
    const todo = product === 'todos'
    const rollback = {
      restore: hash('previous client'),
      ...(todo ? { api: hash('api'), suite: 'integrity' } : {}),
      steps: todo ? 166 : 73,
      launches: todo ? todoProbes() : noteProbes()
    }
    const row = { ...proof, rollback }
    const check = (a, b) =>
      compare(
        product,
        proof.commit,
        fromBuild(a, 'first'),
        fromBuild(b, 'second')
      )
    const historical = a =>
      compare(product, proof.commit, a, {
        ...a,
        symbols: hash('second archive')
      })
    assert.equal(check(row, structuredClone(row)), proof.digest)
    assert.throws(() => check(row, proof), /Missing rollback/)
    if (todo) {
      const admission = {
        ...rollback,
        suite: 'admission',
        steps: 163,
        launches: rollback.launches.filter(
          probe => probe.label !== 'duplicate-operation'
        )
      }
      const before = { ...proof, rollback: admission }
      assert.equal(historical(before), proof.digest)
      assert.throws(() => check(before, structuredClone(before)))
      const legacy = {
        ...before,
        inputs: proof.inputs.map(input =>
          input.file === 'connected.ts'
            ? {
                ...input,
                sha256:
                  'e66c25c81b2e396b9408352a49ffcb0dac5dfc0780110453d0ae1981850c17e2'
              }
            : input
        )
      }
      legacy.digest = proofDigest(legacy)
      assert.equal(check(legacy, structuredClone(legacy)), legacy.digest)
      const storage = {
        ...rollback,
        suite: 'storage',
        steps: 159,
        launches: admission.launches.filter(
          probe => probe.label !== 'invalid-proof'
        )
      }
      const older = { ...proof, rollback: storage }
      assert.equal(historical(older), proof.digest)
      assert.throws(() => check(older, structuredClone(older)))
      const prior = {
        ...rollback,
        steps: 147,
        launches: storage.launches.slice(4)
      }
      const archived = { ...proof, rollback: { ...prior, suite: 'handoff' } }
      assert.equal(historical(archived), proof.digest)
      assert.throws(() => check(archived, structuredClone(archived)))
      for (const bad of [
        prior,
        { ...storage, suite: 'admission' },
        { ...rollback, suite: 'storage' },
        { ...rollback, suite: 'handoff' },
        { ...rollback, suite: undefined }
      ]) {
        const damaged = { ...proof, rollback: bad }
        assert.throws(() => historical(damaged))
      }
    }
    for (const change of [
      { restore: hash('other client') },
      { api: hash('another API') },
      { launches: rollback.launches.toReversed() }
    ])
      assert.throws(() =>
        check(row, { ...proof, rollback: { ...rollback, ...change } })
      )
    for (const change of [
      { restore: 'bad' },
      { steps: 5 },
      { steps: todo ? 152 : 59, launches: rollback.launches.slice(0, -2) },
      {
        steps: rollback.steps - 1,
        launches: rollback.launches.with(0, {
          ...rollback.launches[0],
          steps: 2
        })
      },
      { launches: [] },
      { launches: [rollback.launches[0], rollback.launches[0]] }
    ]) {
      const bad = { ...proof, rollback: { ...rollback, ...change } }
      assert.throws(() => check(bad, bad))
    }
  }
})

test('reject the wrong product and mismatched build digest before signing a local copy', async t => {
  const proof = sampleReport(t, 'notes')
  const root = scratch(t)
  let ran = false
  const run = () => {
    ran = true
  }
  await assert.rejects(
    withRecoveryCopy(root, proof, 'todos', run),
    assert.AssertionError
  )
  await assert.rejects(
    withRecoveryCopy(root, { ...proof, digest: hash('other') }, 'notes', run),
    assert.AssertionError
  )
  assert.equal(ran, false)
})

for (const product of ['todos', 'notes']) {
  test(
    product + ' iOS uses the same Apple provider, app ID and rules as the Mac',
    t => {
      const ios = scratch(t)
      const mac = scratch(t)
      const todos = product === 'todos'
      const stage = todos ? stageConnected : stageNotes
      stage(mac)
      stage(ios, 'ios')
      const app = JSON.parse(readFileSync(join(ios, 'app.json'), 'utf8'))
      assert.deepEqual(app.host, {
        ios: { minimumOS: '17.0', deviceFamily: ['iphone', 'ipad'] }
      })
      assert.equal(app.app.id, apps[product].id)
      assert.deepEqual(app.packages, [apps[product].provider])
      const inputs = manifest(mac)
        .filter(
          entry => entry.file !== 'app.json' && !entry.file.includes('/web/')
        )
        .map(entry => ({
          ...entry,
          file: entry.file.replace('/macos/', '/apple/')
        }))
      const staged = manifest(ios).filter(entry => entry.file !== 'app.json')
      assert.deepEqual(staged, inputs)
      assert(staged.some(entry => entry.file.endsWith('.swift')))
      assert.throws(() => stage(scratch(t), 'unknown'))
    }
  )
  test(
    product + ' rejects unexpected iOS providers, metadata or operations',
    t => {
      const { metadata } = productFiles(t, product)
      const check = input => verifyNativeModules(product, 'ios', input)
      assert.throws(() => check(metadata))
      const data = { ...metadata, target: 'ios' }
      check(data)
      for (const change of [
        obj => {
          obj.surface.artifact_id += '.other'
        },
        obj => {
          obj.surface.entries.pop()
        },
        obj => {
          obj.surface.entries.push(obj.surface.entries[0])
        },
        obj => {
          obj.surface.entries[0].slice = 'extension'
        },
        obj => {
          obj.surface.entries[0].target_schema_digest = 'missing'
        },
        obj => {
          obj.surface.entries[0].provider = 'other'
        },
        obj => {
          obj.grants.push('extra')
        },
        obj => {
          obj.implementations.extra = hash('unexpected')
        }
      ]) {
        const invalid = structuredClone(data)
        change(invalid)
        assert.throws(() => check(invalid))
      }
    }
  )
}

test('rejects missing, wrong-target and unexercised hostless control cases', t => {
  const dir = scratch(t)
  const source = scratch(t)
  writeFileSync(
    join(source, 'controls.test.contract'),
    'test "x":\n  tap "a"\n'
  )
  const run = tests =>
    checkControls(source, dir, 'ios', () => ({ result: { tests } }))
  const row = {
    name: 'x',
    file: 'controls.test.contract',
    inputs: ['open /', 'press a'],
    checkpoint: 'seed',
    platform: 'ios',
    failures: []
  }
  run([row])
  for (const cases of [
    [],
    [row, row],
    [{ ...row, inputs: ['open /'] }],
    [{ ...row, platform: 'web' }],
    [{ ...row, failures: ['failed'] }],
    [{ ...row, checkpoint: null }]
  ]) {
    assert.throws(() => run(cases))
  }
})

test('verify the Android operation list independently from the Apple metadata', t => {
  for (const product of ['todos', 'notes']) {
    const { metadata } = productFiles(t, product)
    const verify = data => verifyNativeModules(product, 'android', data)
    assert.throws(() => verify(metadata))
    metadata.target = 'android'
    verify(metadata)
    assert.throws(() => verify({ ...metadata, grants: ['unknown'] }))
    metadata.surface.entries.pop()
    assert.throws(() => verify(metadata))
  }
})

test('refuse a substituted Android library without downloading or overwriting it', t => {
  const dir = scratch(t)
  const name = 'sqlite-android-2.6.2.aar'
  const jar = join(dir, name)
  const bytes = Buffer.from('damaged cache')
  writeFileSync(jar, bytes)
  const attempt = spawnSync(
    process.execPath,
    [join(root, 'vx/tools/native/exact3-android-libs.mjs')],
    {
      env: { ...process.env, VX_EXACT3_LIBS: dir, PATH: dir },
      encoding: 'utf8'
    }
  )
  assert.equal(attempt.status, 1)
  assert.match(attempt.stderr, /Unexpected library digest for sqlite-android/)
  assert.deepEqual(readFileSync(jar), bytes)
  assert.equal(manifest(dir).length, 1)
})
