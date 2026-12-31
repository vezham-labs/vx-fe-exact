import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { recoveryBinaries } from '../../../apps/crm-e2e/recovery.mjs'
import { sha256, verifyBuild } from '../release/api-build.mjs'

const revision = 'a'.repeat(40)
const modulePath = 'vx.local/todo-api'
const sample = (overrides = {}) => {
  const Settings = Object.entries({
    vcs: 'git',
    'vcs.revision': revision,
    'vcs.modified': 'false',
    '-trimpath': 'true',
    CGO_ENABLED: '1',
    GOOS: process.platform,
    GOARCH: process.arch === 'x64' ? 'amd64' : process.arch,
    ...overrides
  }).map(([Key, Value]) => ({ Key, Value }))
  return {
    Settings,
    Path: modulePath,
    Main: { Path: modulePath },
    GoVersion: 'go1.25.14',
    Deps: [
      {
        Path: 'github.com/mattn/go-sqlite3',
        Version: 'v1.14.32',
        Sum: 'h1:test-fixture'
      }
    ]
  }
}

test('Go service metadata binds the binary to the clean revision and dependencies', () => {
  const info = sample()
  const evidence = verifyBuild(info, revision)
  assert.equal(evidence.revision, revision)
  assert.equal(evidence.dependencies[0].sum, info.Deps[0].Sum)
  for (const key of [
    'vcs.modified',
    'vcs.revision',
    'vcs',
    '-trimpath',
    'CGO_ENABLED',
    'GOOS',
    'GOARCH'
  ]) {
    assert.throws(() => verifyBuild(sample({ [key]: 'unexpected' }), revision))
  }
  assert.throws(
    () => verifyBuild(sample({ 'vcs.modified': 'true' }), revision),
    /uncommitted source/
  )
  assert.throws(
    () => verifyBuild(sample(), 'b'.repeat(40)),
    /Unexpected service revision/
  )
})

test('A different executable, compiler or substituted Go module invalidates the evidence', () => {
  for (const overrides of [
    { Path: 'other' },
    { Main: { Path: 'other' } },
    { GoVersion: 'go1.25.0' },
    { Deps: [] }
  ]) {
    assert.throws(() => verifyBuild({ ...sample(), ...overrides }, revision))
  }
  for (const override of [{ Sum: '' }, { Replace: { Path: './local' } }]) {
    const info = sample()
    Object.assign(info.Deps[0], override)
    assert.throws(() => verifyBuild(info, revision))
  }
})

test('CRM rehearsals require both contracts, both candidate copies and a complete Go restore', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-recovery-pair-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const schema = name =>
    sha256(
      readFileSync(
        new URL('../../../packages/vx/products/' + name, import.meta.url)
      )
    )
  const api = schema('todos/src/generated/openapi.v1.json')
  const candidate = {
    executable: sha256('new'),
    schema: api,
    crmSchema: schema('crm/src/generated/crm.openapi.v1.json')
  }
  const report = {
    kind: 'local-workspace-recovery',
    phases: ['baseline', 'upgrade', 'rollback', 'restore'],
    previous: { executable: sha256('old'), schema: api, crmSchema: null },
    candidate,
    repeat: candidate,
    crmVersionBeforeReplay: 1,
    crmVersion: 1,
    todoChanges: 3
  }
  const check = patch => {
    writeFileSync(
      join(dir, 'passed.json'),
      JSON.stringify({ ...report, ...patch })
    )
    return recoveryBinaries(dir)
  }
  writeFileSync(join(dir, 'previous'), 'old')
  for (const slot of ['candidate', 'repeat'])
    writeFileSync(join(dir, slot), 'new')
  assert.equal(check({})('candidate'), join(dir, 'candidate'))
  for (const overrides of [
    { phases: report.phases.slice(0, -1) },
    { crmVersion: 2 },
    { crmVersionBeforeReplay: 0 },
    {
      candidate: { ...candidate, schema: sha256('stale') },
      repeat: { ...candidate, schema: sha256('stale') },
      previous: { ...report.previous, schema: sha256('stale') }
    },
    {
      candidate: { ...candidate, crmSchema: sha256('stale') },
      repeat: { ...candidate, crmSchema: sha256('stale') }
    },
    { repeat: report.previous }
  ])
    assert.throws(() => check(overrides))
  const verified = check({})
  writeFileSync(join(dir, 'repeat'), 'changed')
  assert.throws(() => verified('repeat'), /Unexpected Go build/)
  assert.throws(() => check({}), /Unexpected Go build/)
})
