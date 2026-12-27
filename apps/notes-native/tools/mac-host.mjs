import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, realpathSync } from 'node:fs'
import { release } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'

const input = key => {
  const value = process.env[key]
  assert(
    value && isAbsolute(value),
    'Set ' + key + ' to a trusted absolute path'
  )
  return realpathSync(value)
}
const digest = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
export const id = 'app.vezham.notes'
const grant = 'sqlite.open app:/data/notes.db'
const app = input('NOTES_MAC_APP')
execFileSync('codesign', ['--verify', '--strict', '--deep', app])
const receipt = JSON.parse(
  readFileSync(join(app, 'Contents/Resources/receipt.json'), 'utf8')
)
assert.equal(receipt.app.id, id)
assert.equal(receipt.platform, 'macos')
assert.equal(receipt.target, 'aarch64-apple-darwin')
assert.equal(receipt.build.trust, 'development')
assert.equal(receipt.build.compat.inputs.grantCeiling, grant)
assert.equal(receipt.build.backendOrigin, null)
const exe = join(app, 'Contents/MacOS/Vezham Notes')
export const control = (nodes, key) => {
  const match = nodes.find(n => !n.inactive && n.props?.testId === key)
  assert(match, 'Missing control ' + key)
  return match
}

export const session = async (home, plan, run) => {
  const start = performance.now()
  const child = spawn('/usr/bin/time', ['-l', exe], {
    cwd: home,
    env: {
      PATH: process.env.PATH,
      HOME: home,
      TMPDIR: home,
      LC_ALL: 'C',
      EXACT_AGENT: '1',
      ...(plan ? { EXACT_PLAN: plan } : {}),
      EXACT_AGENT_STORAGE: 'bench',
      EXACT_FEEDBACK: '0'
    },
    timeout: 90000
  })
  const closed = once(child, 'close')
  let report = ''
  child.stderr.on('data', bytes => {
    report += bytes
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const ask = async request => {
    if (request) child.stdin.write(JSON.stringify(request) + '\n')
    const { done, value } = await lines.next()
    assert(!done, 'Notes closed early ' + report.slice(-512))
    const answer = JSON.parse(value)
    assert(!answer.error, answer.error)
    return answer
  }
  let row
  try {
    row = await run(ask, start)
  } finally {
    child.stdin.end()
    await closed
  }
  assert.equal(child.exitCode, 0, report)
  const peak = report.match(/(\d+)\s+maximum resident set size/)
  assert(peak, 'Missing peak RSS')
  return { ...row, peakMiB: Math.round(Number(peak[1]) / 1048576) }
}

export const bake = root => {
  const baker = input('NOTES_MAC_BAKER')
  const source = join(import.meta.dirname, '..')
  const out = join(root, 'plan')
  execFileSync(
    baker,
    [source, '--out', out, '--platform', 'macos', '--target', receipt.target],
    { cwd: source, timeout: 90000, stdio: ['ignore', 'ignore', 'inherit'] }
  )
  const meta = JSON.parse(readFileSync(join(out, 'app.module.json'), 'utf8'))
  const plan = join(out, 'app.plan')
  assert.equal(meta.appId, id)
  assert.equal(meta.backendOrigin, null)
  assert.equal(meta.grants, grant)
  assert.equal(meta.plan.sha256, digest(plan))
  assert.equal(meta.module.sha256, digest(join(out, 'app.hbc')))
  console.log(
    JSON.stringify({
      darwin: release(),
      host: digest(exe),
      compiler: digest(baker),
      plan: meta.plan.sha256,
      module: meta.module.sha256
    })
  )
  return plan
}
