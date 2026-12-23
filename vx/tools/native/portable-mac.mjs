// vx-bot/NOTE: Exercise the portable simulator protocol against an existing, signed development host.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'

import { measurePlan } from '../release/pilot-sample.mjs'
import { head, verifyBundle } from './simulator-tools.mjs'
import { acrossLaunches, drive, launchEnvironment } from './simulator.mjs'
import { standaloneProject, suiteName } from './stock-project.mjs'

const input = key => {
  const path = process.env[key]
  assert(path && isAbsolute(path), 'Set ' + key + ' to a trusted absolute path')
  return realpathSync(path)
}
const dir = process.cwd()
const { project, bundle, exact } = standaloneProject(basename(dir))
const product = project.slice(0, -7)
const app = input(product.toUpperCase() + '_MAC_APP')
const checkout = input('EXACT')
assert.equal(head(checkout), exact)
verifyBundle(app)
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const receipt = json(join(app, 'Contents/Resources/receipt.json'))
assert.equal(receipt.app.id, bundle)
assert.equal(receipt.platform, 'macos')
assert.equal(receipt.target, 'aarch64-apple-darwin')
assert.equal(receipt.build.trust, 'development')
assert.equal(receipt.build.backendOrigin, null)
assert.equal(receipt.development, null)
const executable = join(
  app,
  'Contents/MacOS',
  json(join(dir, 'app.json')).app.name
)
const suite = JSON.parse(
  execFileSync(
    input('VX_CONTRACT_BIN'),
    ['test', join(dir, 'app.test.contract'), '--app', dir],
    { env: { ...process.env, EXACT_ROOT: checkout }, timeout: 60000 }
  )
)
assert.equal(suite.tests[0].name, suiteName(project))
const home = mkdtempSync(join(tmpdir(), 'vx-portable-'))
const out = join(home, 'payload')
const storage = 'suite-' + randomUUID()
const pids = []
try {
  execFileSync(
    input('VX_PROOF_BAKER'),
    [dir, '--out', out, '--platform', 'macos', '--target', receipt.target],
    { stdio: ['ignore', 'ignore', 'inherit'], timeout: 120000 }
  )
  const proof = measurePlan(out, product)
  assert.equal(
    json(join(out, 'app.module.json')).grants,
    receipt.build.compat.inputs.grantCeiling
  )
  const result = await acrossLaunches(suite, async (part, index) => {
    const child = spawn(executable, [], {
      cwd: home,
      env: {
        PATH: process.env.PATH,
        HOME: home,
        TMPDIR: home,
        EXACT_PLAN: join(out, 'app.plan'),
        ...launchEnvironment(index, storage)
      },
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 90000
    })
    const exit = once(child, 'close')
    try {
      assert(child.pid && !pids.includes(child.pid))
      pids.push(child.pid)
      return await drive(part, child.stdout, child.stdin)
    } finally {
      child.stdin.end()
      const [status] = await exit
      assert.equal(status, 0)
    }
  })
  console.log(
    'PASS portable macOS rehearsal',
    JSON.stringify({ project, payload: proof.normalized, pids, ...result })
  )
} finally {
  rmSync(home, { recursive: true, force: true })
}
