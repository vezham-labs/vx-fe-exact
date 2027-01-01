import assert from 'node:assert/strict'
import { appendFileSync, readFileSync, statSync } from 'node:fs'

import { crmInputs } from '../native-kit/cohort.mjs'
import {
  releaseApps as apps,
  hash,
  proofDigest
} from '../native-kit/exact3-payload.mjs'
import {
  verifyNotesLaunches,
  verifyTodoLaunches
} from '../native-kit/exact3-probes.mjs'

const sha = /^[0-9a-f]{64}$/
const buildId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const project = 'vezham-labs/vx-fe-exact'
const slots = ['first', 'second']

// vx-bot/NOTE: Keep workflow provenance outside the build digest. Rerunning just one job must never qualify an older sample.
const source = (id, attempt, slot) => {
  assert(slots.includes(slot))
  for (const value of [id, attempt]) assert.match(value, /^[1-9]\d*$/)
  return { repository: project, id, attempt, slot }
}

export const runInfo = (env, slot, commit, target) => {
  assert.equal(env.GITHUB_REPOSITORY, project)
  assert.equal(env.GITHUB_REF, 'refs/heads/timeline')
  if (target === 'android') {
    assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
    assert.equal(
      env.GITHUB_WORKFLOW_REF,
      project +
        '/.github/workflows/exact3-android-compare.yml@' +
        env.GITHUB_REF
    )
    assert.equal(env.GITHUB_WORKFLOW_SHA, commit)
  }
  assert.equal(env.GITHUB_SHA, commit)
  return source(env.GITHUB_RUN_ID, env.GITHUB_RUN_ATTEMPT, slot)
}

export const serializeReport = report => JSON.stringify(report, null, 2) + '\n'

export const checkFiles = (rows, required) => {
  assert(Array.isArray(rows))
  const files = new Map()
  for (const { file, size, mode, sha256 } of rows) {
    assert(typeof file === 'string' && file.length && !files.has(file))
    assert(!file.split('/').some(part => ['', '.', '..'].includes(part)))
    assert(Number.isSafeInteger(size) && size >= 0)
    assert(Number.isInteger(mode) && mode >= 0 && mode <= 0o777)
    assert.match(sha256, sha)
    files.set(file, size)
  }
  for (const file of required)
    assert(files.get(file) > 0, 'Missing or empty ' + file)
}

export const checkToolchain = toolchain => {
  assert.match(toolchain.exact, /^[0-9a-f]{40}$/)
  for (const lock of [
    'standardLock',
    'cargoLock',
    'bunLock',
    'pnpmLock',
    'esbuildDigest',
    'typescriptDigest'
  ])
    assert.match(toolchain[lock], sha)
  for (const key of [
    'node',
    'swift',
    'xcode',
    'sdk',
    'mac',
    'rust',
    'cargo',
    'bun',
    'typescript',
    'esbuild'
  ])
    assert(toolchain[key], 'Missing version for ' + key)
}

const verify = (report, product, commit) => {
  assert.equal(report.product, product)
  assert.equal(report.commit, commit)
  assert.match(report.symbols, sha)
  checkToolchain(report.toolchain)
  const moduleFiles =
    product === 'todos'
      ? [
          'connected.ts',
          'workspace.ts',
          'modules/todo-store/module.contract',
          'modules/todo-store/macos/TodoStore.swift',
          'modules/todo-store/web/index.mjs'
        ]
      : [
          'notes.ts',
          'preview.contract',
          'modules/notebook/module.contract',
          'modules/notebook/macos/Notebook.swift'
        ]
  if (product === 'crm')
    assert.deepEqual(report.inputs.map(row => row.file).sort(), crmInputs)
  checkFiles(
    report.inputs,
    product === 'crm'
      ? crmInputs
      : [
          'app.contract',
          'app.json',
          'app.ts',
          'ui.contract',
          'controls.contract',
          ...moduleFiles
        ]
  )
  const executable = 'Contents/MacOS/' + apps[product].executable
  checkFiles(report.payload, [
    'Contents/Info.plist',
    executable,
    'Contents/Resources/plan.bin',
    'Contents/Resources/app.ibc',
    ...(product === 'crm' ? [] : ['Contents/Resources/ExactModules.json'])
  ])
  assert(
    report.payload.find(item => item.file === executable).mode & 0o100,
    'Missing executable bit'
  )
  assert.equal(proofDigest(report), report.digest, 'Report digest mismatch')
}

// vx-bot/NOTE: Rollback runs use local fixtures outside the build digest. Compare them separately so matching binaries cannot hide different tests or restore clients.
const verifyRollback = (product, report) => {
  assert(!report.run, 'Rollback reports must be local')
  const { restore, api, steps, launches, suite } = report.rollback
  assert.match(restore, sha)
  if (product === 'todos') {
    assert.match(api, sha)
    if (report.buildId) {
      // vx-bot/NOTE: Read the older admission reports only for the archived pre-validation Todos source.
      const previous =
        report.inputs.find(row => row.file === 'connected.ts')?.sha256 ===
        'e66c25c81b2e396b9408352a49ffcb0dac5dfc0780110453d0ae1981850c17e2'
      assert.equal(suite, previous ? 'admission' : 'integrity')
    } else
      assert([undefined, 'handoff', 'storage', 'admission'].includes(suite))
    const sequence = suite ?? (launches.length === 22 ? 'original' : 'handoff')
    assert.equal(steps, verifyTodoLaunches(launches, sequence))
  } else {
    assert.equal(suite, undefined)
    assert.equal(api, undefined)
    assert.equal(steps, verifyNotesLaunches(launches))
  }
}

export const verifyLocalRollback = (product, proof) => {
  assert(Object.hasOwn(apps, product))
  assert.match(proof.commit, /^[a-f0-9]{40}$/)
  assert(
    !proof.run && !proof.performance && proof.rollback,
    'Expected a local rollback build'
  )
  assert.match(
    proof.symbolUuid,
    /^[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}$/
  )
  if (proof.buildId !== undefined) assert.match(proof.buildId, buildId)
  verify(proof, product, proof.commit)
  verifyRollback(product, proof)
  if (product === 'todos') assert.equal(proof.rollback.suite, 'integrity')
}

// vx-bot/NOTE: File paths and inodes change when a report is copied. Compare the IDs issued by the two builds before crediting a repeat.
export const checkBuilds = (first, second, hosted) => {
  if (
    !hosted &&
    !Object.hasOwn(first, 'buildId') &&
    !Object.hasOwn(second, 'buildId')
  ) {
    // vx-bot/NOTE: Older local reports could differ only in their external symbol ZIPs.
    assert.notEqual(
      first.symbols,
      second.symbols,
      'Expected two separate builds'
    )
    return
  }
  assert.match(first.buildId, buildId)
  assert.match(second.buildId, buildId)
  assert.notEqual(first.buildId, second.buildId, 'Expected two separate builds')
}

export const compare = (product, commit, first, second, env) => {
  assert(Object.hasOwn(apps, product))
  assert.match(commit, /^[a-f0-9]{40}$/)
  const reports = [first, second]
  const run = first.run
  for (const [index, report] of reports.entries()) {
    const slot = slots[index]
    if (env) assert.deepEqual(report.run, runInfo(env, slot, commit))
    else if (run || second.run) {
      assert(run && second.run, 'Cannot mix local and GitHub reports')
      assert.deepEqual(report.run, source(run.id, run.attempt, slot))
    }
    verify(report, product, commit)
  }
  for (const name of ['toolchain', 'inputs', 'payload'])
    assert.deepEqual(first[name], second[name])
  // vx-bot/NOTE: The original local sample format had no UUID. The workflow always requires the checked value.
  if (
    env ||
    run ||
    first.buildId !== undefined ||
    first.symbolUuid !== undefined ||
    second.symbolUuid !== undefined
  ) {
    assert.match(
      first.symbolUuid,
      /^[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}$/
    )
    assert.equal(first.symbolUuid, second.symbolUuid)
  }
  if (reports.some(report => Object.hasOwn(report, 'rollback'))) {
    assert(
      !env && !run && first.symbolUuid,
      'Expected local symbol-checked recovery reports'
    )
    for (const report of reports) {
      assert(report.rollback, 'Missing rollback evidence')
      verifyRollback(product, report)
    }
    assert.deepEqual(
      first.rollback,
      second.rollback,
      'Different rollback results'
    )
  }
  assert.equal(first.digest, second.digest)
  checkBuilds(first, second, env || run)
  return first.digest
}

export const readPair = paths => {
  assert.equal(paths.length, 2, 'Expected two saved JSON reports')
  const [a, b] = paths.map(file => statSync(file))
  assert(a.dev !== b.dev || a.ino !== b.ino, 'Choose two separate reports')
  return paths.map(file => {
    const data = readFileSync(file, 'utf8')
    const report = JSON.parse(data)
    assert.equal(
      data,
      serializeReport(report),
      'Use the saved report without editing it'
    )
    return report
  })
}

if (import.meta.main) {
  const [product, commit, ...files] = process.argv.slice(2)
  const ci = process.env.GITHUB_ACTIONS === 'true'
  const reports = ci
    ? slots.map(slot => {
        const name = slot.toUpperCase()
        assert.equal(process.env[name + '_STATUS'], 'success')
        return JSON.parse(process.env[name])
      })
    : readPair(files)
  const digest = compare(
    product,
    commit,
    reports[0],
    reports[1],
    ci ? process.env : undefined
  )
  const lines = [
    'Unsigned Exact 3 Mac match for ' + product + ' at ' + commit,
    'Build SHA-256 ' + digest,
    reports[0].buildId
      ? 'Build IDs ' + reports.map(report => report.buildId).join(' and ')
      : 'Archived local comparison. These reports predate build IDs.',
    ...(reports[0].rollback
      ? [
          'Matching rollback results for ' +
            reports[0].rollback.launches.length +
            ' launches and ' +
            reports[0].rollback.steps +
            ' steps'
        ]
      : []),
    ...reports.map(
      (report, i) => slots[i] + ' JSON SHA-256 ' + hash(serializeReport(report))
    )
  ]
  const text = lines.join('\n\n') + '\n'
  console.log(text)
  if (ci) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
}
