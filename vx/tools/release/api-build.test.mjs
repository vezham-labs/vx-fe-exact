import assert from 'node:assert/strict'
import { test } from 'node:test'

import { verifyBuild } from './api-build.mjs'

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
