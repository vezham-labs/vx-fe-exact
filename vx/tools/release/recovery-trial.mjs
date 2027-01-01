import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { hash } from '../native-kit/exact3-payload.mjs'
import { reviewRecovery } from './recovery-record.mjs'

const sha = /^[a-f0-9]{64}$/
const devices = {
  iphone: /^iPhone-[0-9]/,
  ipad: /^iPad-/,
  duo: /^iPhone-Duo$/
}
const title = text => text[0].toUpperCase() + text.slice(1)

// vx-bot/NOTE: Report digests come from the test runner separately from the transfer.
// Match each launch against the already verified provider manifest.
export const checkTrial = (report, receipt, family, archive) => {
  const android = family === 'android'
  const { identity, packages } = receipt
  const { platform, checks } = report
  assert.equal(report.family, family)
  assert.equal(identity.target, android ? 'android' : 'ios')
  assert.deepEqual(report.provider, identity)
  assert.equal(report.source, identity.commit)
  assert.match(archive, sha)
  assert.equal(report.kit, archive)
  assert.equal(new Date(report.completedAt).toISOString(), report.completedAt)
  if (android) {
    assert.equal(platform.abi, 'arm64-v8a')
    assert.match(platform.api, /^\d+$/)
    assert.match(platform.model, /^Medium_Phone_API_/)
  } else {
    assert(Object.hasOwn(devices, family))
    assert.match(platform.type, devices[family])
    assert.match(platform.version, /^\d+-\d+$/)
    assert.match(platform.observer, sha)
  }

  assert(Array.isArray(checks))
  let i = 0
  const pids = new Set()
  for (const product of ['todos', 'notes', 'crm']) {
    for (const phase of [
      'seed',
      'older',
      'return',
      ...(!android && product === 'crm' ? ['reopen'] : [])
    ]) {
      const version = phase === 'older' ? 'previous' : 'current'
      const item = packages.find(
        p => p.product === product && p.version === version
      )
      assert(item)
      const first = checks[i]
      assert(first, 'Missing launch for ' + product + ' ' + phase)
      const pid = String(first.pid)
      assert.match(pid, /^[1-9]\d*$/)
      assert(
        !pids.has(pid),
        'Expected a new process for a replacement or reopen'
      )
      pids.add(pid)
      const inspect = (method, angle) => {
        const row = checks[i++]
        assert(row, 'Missing check ' + method)
        assert.equal(row.pid, first.pid)
        assert.equal(row.product, product)
        assert.equal(row.phase, phase)
        assert.equal(row.version, version)
        assert.equal(row.sha256, item.sha256)
        assert.equal(row.method, method)
        assert.equal(row.angle, angle)
        if (!android) assert(Number.isSafeInteger(row.width) && row.width > 0)
        return row
      }
      const fold = family === 'duo' && product === 'crm' && phase === 'return'
      const method = 'test' + title(product) + title(phase)
      const row = inspect(android ? undefined : method, fold ? 0 : undefined)
      if (android) continue
      if (product !== 'crm') {
        assert.match(row.closedSHA256, sha)
        continue
      }
      if (phase === 'return') {
        if (fold) {
          for (const angle of [130, 180, 0]) {
            const { width } = inspect('testCrmFold', angle)
            assert(angle === 0 ? width === row.width : width > row.width)
          }
        }
        assert.equal(inspect('testCrmDiscard').storedDraft, false)
      } else assert.equal(row.storedDraft, phase !== 'reopen')
    }
  }
  assert.equal(i, checks.length, 'Unexpected extra checks')
  return {
    family,
    source: report.source,
    platform,
    launches: pids.size,
    checks: i
  }
}

const read = (file, digest) => {
  assert(isAbsolute(file))
  const info = lstatSync(file)
  assert(info.isFile() && info.size < 256 * 1024)
  assert.match(digest, sha)
  const raw = readFileSync(file)
  assert.equal(hash(raw), digest, 'Unexpected report or receipt digest')
  return JSON.parse(raw.toString('utf8'))
}
export const reviewTrial = env => {
  const verified = reviewRecovery(env)
  const receipt = read(
    join(env.VX_RECOVERY_DIR, 'recovery.json'),
    verified.receipt
  )
  const report = read(env.VX_TRIAL_REPORT, env.VX_TRIAL_SHA256)
  return checkTrial(
    report,
    receipt,
    env.VX_TRIAL_FAMILY,
    env.VX_RECOVERY_ARCHIVE_SHA256
  )
}

if (import.meta.main) console.log(JSON.stringify(reviewTrial(process.env)))
