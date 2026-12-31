import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const reader = join(import.meta.dirname, 'read-report-zip.py')
const args = Object.freeze(['-I', reader])

// vx-bot/NOTE: Use the checked-in parser with fixed arguments. The only
// untrusted input is the bounded ZIP on stdin. Never extract its files.
export const readReportZip = bytes => {
  assert(
    Buffer.isBuffer(bytes) && bytes.length <= 8 * 1024 * 1024,
    'Invalid report archive'
  )
  const result = spawnSync('python3', args, {
    env: { PATH: process.env.PATH },
    input: bytes,
    stdio: 'pipe',
    maxBuffer: 5 * 1024 * 1024,
    timeout: 10000
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0, 'Invalid report ZIP contents')
  return JSON.parse(result.stdout)
}
