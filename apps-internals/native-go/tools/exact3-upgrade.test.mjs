import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'

import { checkUpgrade } from './exact3/check-upgrade.mjs'

const handbook = resolve(import.meta.dirname, '../../../vx/handbooks/native')
const read = file => readFileSync(resolve(handbook, file))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

test('upgrades preserve the complete historical v1.0 approval and RC.6 lock', () => {
  const bytes = read('v1.0-internal.json')
  assert.equal(
    hash(bytes),
    'ec66e39fd632075db3b5583fbeef64ea0b8af2e02fdc27b12f821eecfba0ac1b'
  )
  const {
    frameworkLock,
    admittedProducts,
    products,
    status,
    distributionApproved
  } = JSON.parse(bytes)
  assert.equal(hash(read(frameworkLock.file)), frameworkLock.sha256)
  assert.equal(status, 'internal-stable')
  assert.equal(distributionApproved, false)
  assert.deepEqual(admittedProducts, ['todos', 'notes', 'crm'])
  const digests = admittedProducts.flatMap(key =>
    Object.values(products[key].recoverySha256).flatMap(pair => [
      pair.previous,
      pair.current
    ])
  )
  assert.equal(digests.length, 24)
  assert.equal(new Set(digests).size, 24)
  for (const digest of digests) assert.match(digest, /^[a-f0-9]{64}$/)
})

test('a candidate must be an exact commit and cannot point at an arbitrary checkout', () => {
  assert.throws(() => checkUpgrade(handbook, 'main'), /match/)
  assert.throws(
    () => checkUpgrade(handbook, '0'.repeat(40)),
    /selected Exact commit/
  )
})
