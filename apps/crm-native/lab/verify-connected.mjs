import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// vx-bot/NOTE: Use the extracted kit and the result bundles on the lab Mac.
// A receipt on its own is insufficient to certify an Apple UI run.
const families = {
  iphone: ['iPhone-17-Pro', '26-3'],
  ipad: ['iPad-Pro-11-inch-M5-12GB', '26-3'],
  duo: ['iPhone-Duo', '27-3']
}
const hash = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
const api = hash('todo-api')
const inspect = family => {
  const candidates = globSync(family + '-*/passed.json')
  assert.equal(
    candidates.length,
    1,
    'Use one successful ' + family + ' run per verification folder'
  )
  const path = candidates[0]
  const receipt = JSON.parse(readFileSync(path, 'utf8'))
  assert.equal(receipt.bundle, 'app.vezham.crm.exact3.lab')
  assert.equal(receipt.api, api)
  assert.equal(receipt.revision, 2)
  const { checks } = receipt
  if (family === 'android') {
    assert.equal(receipt.avd, 'Medium_Phone_API_36.1')
    assert.deepEqual(checks, ['draft', 'conflict', 'commit', 'reader'])
    assert.equal(receipt.apk, hash('crm.apk'))
  } else {
    assert.equal(receipt.family, family)
    assert.deepEqual([receipt.type, receipt.version], families[family])
    assert.equal(receipt.executable, hash('CRM Notes Lab.app/CRM Notes Lab'))
    assert.deepEqual(
      checks.map(c => c.method),
      ['testDraft', 'testConflict', 'testCommit', 'testReader']
    )
    assert(
      checks.every(
        c =>
          Number.isInteger(c.pid) &&
          c.pid > 0 &&
          Number.isInteger(c.width) &&
          c.width > 0
      )
    )
    assert.notEqual(checks[0].pid, checks[1].pid)
    assert.equal(checks[1].pid, checks[2].pid)
    assert.notEqual(checks[2].pid, checks[3].pid)
    if (family === 'duo') {
      assert.deepEqual(
        checks.map(c => c.angle),
        [0, 130, 180, 0]
      )
      assert.equal(checks[0].width, checks[3].width)
      assert(
        checks[1].width > checks[0].width && checks[2].width > checks[0].width
      )
    }
    for (const row of checks) {
      const result = JSON.parse(
        execFileSync(
          'xcrun',
          [
            'xcresulttool',
            'get',
            'test-results',
            'summary',
            '--compact',
            '--path',
            join(dirname(path), row.method + '.xcresult')
          ],
          { encoding: 'utf8' }
        )
      )
      assert(
        result.result === 'Passed' &&
          result.passedTests === 1 &&
          !result.failedTests &&
          !result.skippedTests
      )
    }
  }
  console.log('PASS', family, checks.length, hash(path))
}
const selected = process.argv.slice(2)
const targets = selected.length
  ? selected
  : [...Object.keys(families), 'android']
for (const family of targets) {
  assert(Object.hasOwn(families, family) || family === 'android')
  inspect(family)
}
console.log('Verified', targets.length, 'reports against Go', api)
