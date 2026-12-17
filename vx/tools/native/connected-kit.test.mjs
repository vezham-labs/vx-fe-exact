import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'

import { checkBuild, checkRun } from './connected-kit.mjs'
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
