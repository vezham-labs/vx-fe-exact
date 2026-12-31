import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

import { hash } from '../native-kit/exact3-payload.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'
import { webProofDigest } from './pilot-sample.mjs'
import { requireFreshWeb } from './web-build.mjs'
import { compareWeb } from './web-evidence.mjs'

const commit = 'a'.repeat(40)
const env = {
  GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact',
  GITHUB_REF: 'refs/heads/timeline',
  GITHUB_SHA: commit,
  GITHUB_RUN_ID: '423',
  GITHUB_RUN_ATTEMPT: '2'
}
const fixture = t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-web-proof-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const make = (slot, hosted = false) => {
  const product = name => ({
    normalized: hash(name),
    raw: hash(name + slot),
    files: 10
  })
  const dependencies = {
    node: 'v24.20.0',
    pnpm: 'pnpm@12.14.0',
    host: 'linux-x64'
  }
  for (const key of [
    'installed',
    'lock',
    'crmConfig',
    'crmManifest',
    'notesConfig',
    'notesManifest',
    'todosConfig',
    'todosManifest',
    'proDist',
    'proManifest',
    'workspace',
    'rootManifest'
  ])
    dependencies[key] = hash(key)
  const input = {
    platform: 'web',
    commit,
    dependencies,
    products: {
      todos: product('todos'),
      notes: product('notes'),
      crm: product('crm')
    }
  }
  const report = {
    ...input,
    digest: webProofDigest(input),
    slot,
    buildId: randomUUID()
  }
  if (hosted) report.run = runInfo(env, slot, commit)
  return report
}

test('fresh compilation rejects stale output in any pilot and inherited app settings', t => {
  const dir = fixture(t)
  requireFreshWeb(dir, {})
  for (const field of ['V_APP_NAME', 'V_APP_ID', 'V_APP_VER'])
    assert.throws(() => requireFreshWeb(dir, { [field]: 'todos' }), /inherited/)
  for (const name of ['todos', 'notes', 'crm'])
    for (const output of ['.output', '.nitro', 'dist', 'out-tsc']) {
      const path = join(dir, 'apps', name, output)
      mkdirSync(path, { recursive: true })
      assert.throws(() => requireFreshWeb(dir, {}), /fresh checkout/)
      rmSync(path, { recursive: true })
    }
})

test('match independent web reports and reject replay, incomplete evidence and product drift', () => {
  const a = make('first')
  const b = make('second')
  assert.equal(compareWeb(commit, a, b), a.digest)
  assert.equal(compareWeb(commit, a, { ...b, products: a.products }), a.digest)
  assert.throws(() => compareWeb(commit, a, a))
  assert.throws(
    () => compareWeb(commit, a, { ...b, buildId: a.buildId }),
    /independent/
  )
  assert.throws(() => compareWeb(commit, b, a))
  assert.throws(() => compareWeb(commit, 'first', b))
  for (const change of [
    { commit: '0'.repeat(40) },
    { platform: 'macos' },
    { buildId: '' },
    { digest: a.products.todos.raw },
    { products: { notes: b.products.notes } },
    { dependencies: { ...b.dependencies, proDist: undefined } }
  ])
    assert.throws(() => compareWeb(commit, a, { ...b, ...change }))
  for (const key of [
    'lock',
    'installed',
    'notesManifest',
    'crmManifest',
    'crmConfig',
    'proDist',
    'workspace',
    'rootManifest'
  ]) {
    const other = make('second')
    other.dependencies[key] = hash('other')
    other.digest = webProofDigest(other)
    assert.throws(() => compareWeb(commit, a, other), /inputs differ/)
  }
  b.products.notes.normalized = hash('changed')
  b.digest = webProofDigest(b)
  assert.throws(() => compareWeb(commit, a, b), /payloads differ/)
})

test('both web builds require CRM even when the old pair matches', () => {
  const a = make('first')
  const b = make('second')
  for (const report of [a, b]) {
    delete report.products.crm
    report.digest = webProofDigest(report, { startupOnly: true })
  }
  assert.throws(() => compareWeb(commit, a, b))
  for (const report of [a, b]) {
    delete report.dependencies.crmConfig
    delete report.dependencies.crmManifest
    report.digest = webProofDigest(report, { startupOnly: true })
  }
  assert.throws(() => compareWeb(commit, a, b))
})

test('a missing CRM raw digest or a changed CRM payload fails comparison', () => {
  const a = make('first')
  const b = make('second')
  delete b.products.crm.raw
  assert.throws(() => compareWeb(commit, a, b))
  b.products.crm.raw = hash('other time')
  b.products.crm.normalized = hash('changed script')
  b.digest = webProofDigest(b)
  assert.throws(() => compareWeb(commit, a, b), /payloads differ/)
})

test('both hosted jobs belong to the reviewed run and attempt even on offline recheck', () => {
  const a = make('first', true)
  const b = make('second', true)
  assert.equal(compareWeb(commit, a, b, env), a.digest)
  assert.equal(compareWeb(commit, a, b), a.digest)
  assert.throws(() => compareWeb(commit, a, make('second')), /mix/)
  assert.throws(() => compareWeb(commit, make('first'), make('second'), env))
  assert.throws(() =>
    compareWeb(commit, a, b, { ...env, GITHUB_RUN_ATTEMPT: '3' })
  )
  assert.throws(() =>
    compareWeb(commit, a, b, { ...env, GITHUB_REF: 'refs/heads/test' })
  )
  for (const update of [
    { slot: 'first' },
    { attempt: '1' },
    { id: '999' },
    { repository: 'other' }
  ]) {
    const altered = { ...b, run: { ...b.run, ...update } }
    assert.throws(() => compareWeb(commit, a, altered))
    assert.throws(() => compareWeb(commit, a, altered, env))
  }
})

const cli = join(import.meta.dirname, 'web-evidence.mjs')
test('offline verification reads two unedited reports and prints their hashes', t => {
  const dir = fixture(t)
  const files = ['first', 'second'].map(slot => join(dir, slot + '.json'))
  const a = make('first')
  const b = make('second')
  const verify = () =>
    execFileSync(process.execPath, [cli, commit, ...files], {
      env: {},
      encoding: 'utf8',
      stdio: 'pipe'
    })
  writeFileSync(files[0], serializeReport(a))
  writeFileSync(files[1], serializeReport(b))
  const out = verify()
  for (const r of [a, b]) assert(out.includes(hash(serializeReport(r))))
  writeFileSync(files[1], serializeReport(a))
  assert.throws(verify)
  writeFileSync(files[1], JSON.stringify(b))
  assert.throws(verify)
})

test('web workflow passes two reports and checks job status and published digests', t => {
  const root = resolve(import.meta.dirname, '../../..')
  const jobs = file =>
    parse(readFileSync(join(root, '.github/workflows', file + '.yml'), 'utf8'))
      .jobs
  const worker = jobs('pilot-sample').sample
  const build = worker.steps.find(step => step.id === 'web')
  assert.match(build.run, /web-build\.mjs/)
  assert.equal(build.if, "inputs.target == 'web'")
  assert.equal(worker.outputs.report, '${{ steps.web.outputs.report }}')
  const artifact = worker.steps.find(step =>
    step.uses?.startsWith('actions/upload-artifact@')
  )
  assert.equal(artifact.with.path, build.env.REPORT)
  assert.equal(artifact.with['if-no-files-found'], 'error')
  const judge = jobs('pilot-compare').compare.steps.at(-1)
  assert.match(judge.run, /web-evidence\.mjs/)
  const dir = fixture(t)
  const summary = join(dir, 'summary')
  const options = {
    ...env,
    GITHUB_ACTIONS: 'true',
    GITHUB_STEP_SUMMARY: summary
  }
  for (const slot of ['first', 'second']) {
    const report = make(slot, true)
    const name = slot.toUpperCase()
    assert.equal(
      judge.env[name + '_REPORT'],
      '${{ needs.' + slot + '.outputs.report }}'
    )
    options[name + '_STATUS'] = 'success'
    options[name + '_DIGEST'] = report.digest
    options[name + '_REPORT'] = JSON.stringify(report)
  }
  const run = changes =>
    execFileSync(process.execPath, [cli, commit], {
      stdio: 'pipe',
      env: { ...options, ...changes }
    })
  for (const update of [
    { SECOND_STATUS: 'skipped' },
    { FIRST_REPORT: '' },
    { SECOND_DIGEST: 'wrong' },
    { GITHUB_RUN_ATTEMPT: '1' }
  ])
    assert.throws(() => run(update))
  run({})
  assert(readFileSync(summary, 'utf8').includes(options.FIRST_DIGEST))
})
