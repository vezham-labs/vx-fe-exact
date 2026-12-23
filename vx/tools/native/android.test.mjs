import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  androidEvidence,
  installedAPK,
  projectFor,
  verifyBuild
} from './android.mjs'

test('only registered Android apps with the reviewed launcher can build', () => {
  assert.throws(() => projectFor('../unregistered'))
  assert.equal(projectFor('native-go').bundle, 'app.vezham.native.go')
  const project = projectFor('todos-native')
  assert.equal(project.bundle, 'app.vezham.todos')
  assert.match(project.pin, /^[0-9a-f]{40}$/)
})
test('refuse Android artifacts from another build, target or app', () => {
  const project = projectFor('todos-native')
  const commit = 'a'.repeat(40),
    digest = 'b'.repeat(64)
  const build = {
    run: '123',
    attempt: '1',
    project: project.name,
    commit,
    exact: project.pin,
    sha256: digest,
    bundle: project.bundle,
    abi: 'arm64-v8a',
    trust: 'development'
  }
  verifyBuild(build, project, commit, digest)
  for (const change of [
    { project: 'unregistered' },
    { run: '../invalid' },
    { attempt: '0' },
    { commit: 'f'.repeat(40) },
    { exact: '' },
    { sha256: '0'.repeat(64) },
    { bundle: 'com.vezham.todos' },
    { abi: 'x86_64' },
    { trust: 'production' }
  ])
    assert.throws(() =>
      verifyBuild({ ...build, ...change }, project, commit, digest)
    )
})

test('stock Android requires a fresh matching test and the reviewed installed binary', () => {
  const project = projectFor('native-go')
  const hash = '1'.repeat(64)
  const name =
    'open, reload and switch trusted previews without carrying unfinished edits'
  const result = {
    passed: 1,
    failed: 0,
    skipped: 0,
    results: [{ name, failures: [] }]
  }
  const check = (override = {}, digest = hash) =>
    androidEvidence(project, { ...result, ...override }, digest, hash)
  assert.deepEqual(check(), { test: name, installedSHA256: hash })
  for (const override of [
    { passed: 0 },
    { skipped: 1 },
    { failed: 1 },
    { cached: 1 },
    { results: [] },
    { results: [{ name, failures: ['error'] }] },
    { results: [{ name, failures: [], skipped: 'on web' }] }
  ]) {
    assert.throws(() => check(override))
  }
  assert.throws(() => check({}, '2'.repeat(64)))
  assert.throws(() =>
    androidEvidence(projectFor('todos-native'), result, hash, hash)
  )
})

test('only a single installed base APK can supply device evidence', () => {
  const apk = '/data/app/~~abc==/app.vezham.native.go-xy_23==/base.apk'
  assert.equal(installedAPK('package:' + apk), apk)
  for (const value of [
    '',
    'package:/tmp/other.apk',
    'package:' + apk + '\npackage:' + apk,
    'package:/data/app/../base.apk',
    'package:/data/app/a b/base.apk'
  ]) {
    assert.throws(() => installedAPK(value))
  }
})

test('standalone APK evidence must match the current Contract scenario for each app', () => {
  const sha = 'e'.repeat(64)
  for (const [app, name] of [
    ['todos', 'add, complete, edit, reopen and delete todos'],
    ['notes', 'keep edits, search across folders, pin and recover from trash']
  ]) {
    const project = projectFor(app + '-native')
    assert.equal(project.bundle, 'app.vezham.' + app)
    const check = label =>
      androidEvidence(
        project,
        {
          passed: 1,
          failed: 0,
          skipped: 0,
          results: [{ name: label, failures: [] }]
        },
        sha,
        sha
      )
    assert.equal(check(name).test, name)
    assert.throws(() => check('add, complete, reopen and delete todos'))
  }
})
