import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

import { measurePlan, proofDigest, webProducts } from './pilot-sample.mjs'

const scratch = t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-sample-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const digest = body => createHash('sha256').update(body).digest('hex')
const receipt = dir => {
  const write = (name, text) => {
    writeFileSync(join(dir, 'app.' + name), text)
    return { sha256: digest(text) }
  }
  const meta = {
    appId: 'app.vezham.todos',
    backendOrigin: null,
    grants: '',
    plan: write('plan', 'view'),
    module: write('hbc', 'data'),
    web: write('js', 'script')
  }
  write('module.json', JSON.stringify(meta))
  return meta
}
test('rejects the wrong application, grants, origin and modified payloads', t => {
  const dir = scratch(t)
  for (const file of ['app.hbc', 'app.js', 'app.plan']) {
    receipt(dir)
    assert.equal(measurePlan(dir, 'todos').files, 4)
    writeFileSync(join(dir, file), 'changed')
    assert.throws(() => measurePlan(dir, 'todos'))
  }
  for (const fields of [
    { appId: 'app.vezham.notes' },
    { grants: 'net.fetch https://example.invalid' },
    { backendOrigin: 'http://127.0.0.1' }
  ]) {
    const meta = receipt(dir)
    writeFileSync(
      join(dir, 'app.module.json'),
      JSON.stringify({ ...meta, ...fields })
    )
    assert.throws(() => measurePlan(dir, 'todos'))
  }
})
test('only matches identical normalized inputs on the same revision and target', () => {
  const notes = { normalized: digest('notes'), files: 4, raw: digest('raw') }
  const todos = { normalized: digest('todos'), files: 4 }
  const crm = { normalized: digest('crm'), files: 4 }
  const input = {
    platform: 'web',
    commit: 'c'.repeat(40),
    dependencies: { lock: digest('lock'), node: '24' },
    products: { notes, todos, crm }
  }
  const proof = proofDigest(input)
  const change = options => proofDigest({ ...input, ...options })
  assert.equal(
    proof,
    change({
      products: { crm, todos, notes: { ...notes, raw: digest('other time') } }
    })
  )
  assert.equal(
    proof,
    change({ dependencies: { node: '24', lock: digest('lock') } })
  )
  assert.notEqual(
    proof,
    change({ dependencies: { node: '24', lock: digest('new lock') } })
  )
  assert.notEqual(proof, change({ commit: 'b'.repeat(40) }))
  const pair = { notes, todos }
  assert.throws(() => change({ products: pair }))
  assert.throws(() => change({ platform: 'android' }))
  const startup = proofDigest(
    { ...input, products: pair },
    { startupOnly: true }
  )
  assert.notEqual(proof, startup)
  assert.notEqual(startup, change({ platform: 'android', products: pair }))
  assert.notEqual(
    proof,
    change({
      products: {
        crm,
        todos,
        notes: { ...notes, normalized: digest('changed') }
      }
    })
  )
  assert.throws(() => change({ products: { notes } }))
  assert.throws(() => change({ platform: 'device' }))
  assert.throws(() => change({ commit: 'timeline' }))
})
const workflow = name =>
  parse(
    readFileSync(
      resolve(
        import.meta.dirname,
        '../../../.github/workflows/' + name + '.yml'
      ),
      'utf8'
    )
  )
test('manual comparison needs two successes with the same nonempty digest', t => {
  const { on, jobs, permissions } = workflow('pilot-compare')
  assert.deepEqual(Object.keys(on), ['workflow_dispatch'])
  assert.deepEqual(permissions, { contents: 'read' })
  assert.equal(jobs.first.with.slot, 'first')
  assert.equal(jobs.second.with.slot, 'second')
  assert.deepEqual(jobs.first, {
    ...jobs.second,
    with: { ...jobs.second.with, slot: 'first' }
  })
  assert.equal(jobs.first.uses, './.github/workflows/pilot-sample.yml')
  assert.deepEqual(jobs.compare.needs, ['first', 'second'])
  const expected = digest('release')
  const summary = join(scratch(t), 'step.md')
  const check = overrides =>
    execFileSync(
      '/bin/bash',
      ['--noprofile', '--norc', '-c', jobs.compare.steps[0].run],
      {
        stdio: 'pipe',
        env: {
          TARGET: 'macos',
          FIRST: expected,
          SECOND: expected,
          FIRST_STATUS: 'success',
          SECOND_STATUS: 'success',
          GITHUB_SHA: 'a'.repeat(40),
          GITHUB_STEP_SUMMARY: summary,
          ...overrides
        }
      }
    )
  for (const invalid of [
    { FIRST_STATUS: 'skipped' },
    { SECOND_STATUS: 'failure' },
    { FIRST: '', SECOND: '' },
    { FIRST: 'bad', SECOND: 'bad' },
    { SECOND: digest('other') }
  ]) {
    assert.throws(() => check(invalid))
  }
  check({})
  assert(readFileSync(summary, 'utf8').includes(expected))
  const worker = workflow('pilot-sample')
  assert.deepEqual(Object.keys(worker.on), ['workflow_call'])
  assert.deepEqual(worker.permissions, { contents: 'read' })
  assert.match(worker.jobs.sample.if, /github.sha == inputs.commit/)
  assert.match(worker.jobs.sample.if, /refs\/heads\/timeline/)
})

test('install and accessibility checks build every web pilot before opening Chromium', () => {
  const { targets } = JSON.parse(
    readFileSync(new URL('../../project.json', import.meta.url), 'utf8')
  )
  for (const name of ['check:web-install', 'check:web-accessibility']) {
    const target = targets[name]
    assert.equal(target.cache, false)
    const builds = target.dependsOn.filter(dep => dep.target === 'build')
    assert.deepEqual(
      builds.flatMap(dep => dep.projects).sort(),
      webProducts.toSorted()
    )
  }
})
