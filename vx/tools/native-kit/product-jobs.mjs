import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import {
  buildAdapter,
  buildPlan,
  registry,
  releaseRecord
} from './registry.mjs'

const root = resolve(import.meta.dirname, '../../..')
export const jobMatrix = (rows, product, platform) => {
  assert(
    typeof product === 'string' && product.length,
    'Choose one product or *'
  )
  assert(typeof platform === 'string', 'Select one platform per dispatch')
  const matrix = buildPlan(rows, {
    product: product === '*' ? undefined : product,
    platform
  })
  // vx-bot/NOTE: Bound the number of jobs even for a whole portfolio run.
  assert(matrix.include.length <= 128, 'Split this run into smaller cohorts')
  return matrix
}
const head = () =>
  execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()
export const checkedJob = (rows, job) => {
  const { product, platform } = job
  assert(product !== '*', 'A worker accepts a single product')
  const { include } = jobMatrix(rows, product, platform)
  assert.deepEqual(include, [job], 'Job changed since planning')
  const row = rows.find(item => item.name === product)
  return {
    target: job.project + ':' + job.target,
    product: releaseRecord(row),
    adapter: buildAdapter(row, platform)
  }
}

if (import.meta.main) {
  const [action] = process.argv.slice(2)
  assert.equal(process.argv.length, 3)
  const {
    VX_PRODUCT,
    VX_TARGET,
    VX_COMMIT,
    VX_JOB,
    GITHUB_OUTPUT,
    RUNNER_TEMP
  } = process.env
  assert.match(VX_COMMIT, /^[a-f0-9]{40}$/)
  assert.equal(head(), VX_COMMIT, 'Reviewed revision changed')
  const rows = registry(root)
  if (action === 'plan') {
    const jobs = jobMatrix(rows, VX_PRODUCT, VX_TARGET)
    if (GITHUB_OUTPUT)
      appendFileSync(GITHUB_OUTPUT, 'jobs=' + JSON.stringify(jobs) + '\n')
    else console.log(JSON.stringify(jobs, null, 2))
  } else {
    assert.equal(action, 'check')
    const job = JSON.parse(VX_JOB)
    const evidence = checkedJob(rows, job)
    assert.equal(job.platform, VX_TARGET)
    execFileSync(
      'pnpm',
      ['nx', 'run', evidence.target, '--skipNxCache', '--output-style=static'],
      { cwd: root, stdio: 'inherit' }
    )
    assert.equal(head(), VX_COMMIT)
    writeFileSync(
      join(RUNNER_TEMP, 'product-check.json'),
      JSON.stringify(
        { schema: 1, check: 'passed', commit: VX_COMMIT, job, ...evidence },
        null,
        2
      ) + '\n',
      { flag: 'wx' }
    )
  }
}
