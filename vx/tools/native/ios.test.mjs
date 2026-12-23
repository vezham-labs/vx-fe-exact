import assert from 'node:assert/strict'
import { test } from 'node:test'

import { artifactName, checkResult, checkRun, product } from './ios.mjs'

const source = { ...product('todos-native'), commit: '1'.repeat(40) }
const report = {
  ...source,
  run: '123',
  attempt: '1',
  arch: 'arm64',
  deviceType: 'com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro',
  fingerprint: 'a'.repeat(64),
  target: 'aarch64-apple-ios-sim',
  runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-2',
  test: 'add, complete, edit, reopen and delete todos',
  steps: 68,
  assertions: 30,
  passedAt: '2026-12-13T12:00:00Z'
}
const workflow = '.github/workflows/native-ios.yml'
const repo = 'vezham-labs/vx-fe-exact'
const run = {
  path: workflow,
  head_sha: source.commit,
  repository: { full_name: repo },
  head_branch: 'timeline',
  conclusion: 'success',
  run_attempt: 1,
  event: 'workflow_dispatch'
}
const artifact = {
  name: artifactName(source.project, '1', report.fingerprint),
  expired: false
}

test('accepts only registered projects and matching launcher pins', () => {
  assert.throws(() => product('../todos-native'))
  assert.throws(() => product('unknown-native'))
  assert.match(source.exact, /^[a-f0-9]{40}$/)
})
test('requires a second Mac pass from the requested GitHub revision', () => {
  checkResult(report, source)
  for (const change of [
    { run: null },
    { deviceType: 'iPad' },
    { fingerprint: 'fake' },
    { run: '../123' },
    { commit: 'stale' },
    { project: 'other-native' },
    { bundle: 'other.id' },
    { exact: 'moved' },
    { test: 'add, complete, reopen and delete todos' },
    { assertions: 0 },
    { runtime: 'macOS' },
    { arch: 'x86_64' },
    { passedAt: null }
  ]) {
    assert.throws(() => checkResult({ ...report, ...change }, source))
  }
})
test('rejects re-runs, failed jobs, foreign branches and missing artifacts', () => {
  checkRun(report, run, [artifact], repo, workflow)
  for (const change of [
    { conclusion: 'failure' },
    { event: 'pull_request' },
    { head_sha: 'moved' },
    { path: 'other.yml' },
    { head_branch: 'feature' },
    { run_attempt: 2 }
  ]) {
    assert.throws(() =>
      checkRun(report, { ...run, ...change }, [artifact], repo, workflow)
    )
  }
  for (const entries of [
    [],
    [{ ...artifact, expired: true }],
    [{ name: 'wrong' }],
    [{ name: artifactName(report.project, '1', 'b'.repeat(64)) }]
  ]) {
    assert.throws(() => checkRun(report, run, entries, repo, workflow))
  }
})

test('Notes is registered for the simulator and excluded from TestFlight', () => {
  const notes = product('notes-native')
  assert.equal(notes.bundle, 'app.vezham.notes')
  assert.equal(notes.exact, source.exact)
  assert.throws(
    () => checkResult({ ...report, ...notes }, { ...source, ...notes }),
    /limited to simulator/
  )
})
