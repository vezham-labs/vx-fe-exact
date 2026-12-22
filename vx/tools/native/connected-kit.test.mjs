import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  checkBuild,
  checkRun,
  copyConnectedRunner,
  verifiedArchive
} from './connected-kit.mjs'
import { exact, inputs, port } from './connected-mobile.mjs'

const commit = 'a'.repeat(40),
  run = '123',
  attempt = '1'
const repository = { full_name: 'vezham-labs/vx-fe-exact' }
const info = {
  id: 123,
  repository,
  head_repository: repository,
  path: '.github/workflows/native-connected.yml',
  head_branch: 'timeline',
  head_sha: commit,
  event: 'workflow_dispatch',
  conclusion: 'success',
  run_attempt: 1
}
test('requires the reviewed timeline workflow and full successful run', () => {
  assert.equal(checkRun(info, run, commit), attempt)
  for (const key of Object.keys(info))
    assert.throws(() => checkRun({ ...info, [key]: 'different' }, run, commit))
})
test('rejects changed build metadata, source, payload or product', () => {
  const product = 'todos',
    platform = 'ios'
  const { bundle, sourceHash } = inputs(product, platform)
  const payload = Buffer.from('test')
  const request = { product, platform, commit, run, attempt }
  const build = {
    ...request,
    exact,
    bundle,
    sourceHash,
    port,
    file: 'todos.zip',
    sha256: createHash('sha256').update(payload).digest('hex')
  }
  assert.equal(checkBuild(request, build, payload), build)
  for (const key of Object.keys(build))
    assert.throws(() =>
      checkBuild(request, { ...build, [key]: 'different' }, payload)
    )
  assert.throws(() => checkBuild(request, build, Buffer.from('other')))
  assert.throws(() =>
    checkBuild({ ...request, product: 'reminders' }, build, payload)
  )
})

test('rechecks cached bytes against GitHub and never saves a partial response', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-archive-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bytes = Buffer.from('archive')
  const info = {
    id: 11,
    digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
    size_in_bytes: bytes.length
  }
  assert.throws(
    () => verifiedArchive(info, dir, () => bytes.subarray(1)),
    /Incomplete archive/
  )
  assert.deepEqual(
    verifiedArchive(info, dir, () => bytes),
    bytes
  )
  const offline = () => assert.fail('Unexpected download')
  assert.deepEqual(verifiedArchive(info, dir, offline), bytes)
  writeFileSync(join(dir, '11.zip'), 'changed')
  assert.throws(() => verifiedArchive(info, dir, offline), /digest mismatch/)
})

test('the isolated lab kit loads every driver dependency before validating its target', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-connected-kit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  copyConnectedRunner(dir)
  const result = spawnSync(
    process.execPath,
    ['vx/tools/native/connected-lab.mjs', 'invalid'],
    { cwd: dir, encoding: 'utf8', timeout: 5000 }
  )
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Select iphone, ipad, duo or android/)
})
