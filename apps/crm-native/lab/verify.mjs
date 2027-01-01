import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  packetFor,
  registered,
  sha,
  target
} from '../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  checkDuoImage,
  checkProfile,
  duoDisplay,
  iosTarget
} from '../../../vx/tools/native-kit/testing/ios-probe.mjs'
import { readPackets } from './inputs.mjs'

const { env } = process
const receipts = {
  iphone: env.VX_IOS_RECEIPT_SHA256,
  ipad: env.VX_IOS_RECEIPT_SHA256,
  duo: env.VX_DUO_RECEIPT_SHA256,
  android: env.VX_ANDROID_RECEIPT_SHA256
}
const lab = process.argv[3] === '--playground'
const phases = lab
  ? ['editor', 'people', 'feedback', 'returned']
  : ['directory', 'conflict', 'resolved', 'returned']
assert.equal(process.argv[2], '--interactions')
assert.equal(registered, lab ? 'playground' : 'crm')
const reports = env.VX_INTERACTION_REPORTS
const families = process.argv.slice(lab ? 4 : 3)
for (const family of families.length ? families : Object.keys(receipts)) {
  assert(Object.hasOwn(receipts, family))
  const report = JSON.parse(
    readFileSync(join(reports, family + '.json'), 'utf8')
  )
  const { device, pid, checks, final } = report
  assert.equal(device.family, family)
  assert.equal(report.format, 1)
  assert.equal(report.project, registered)
  assert.match(receipts[family], /^[a-f0-9]{64}$/)
  assert.equal(report.kit, receipts[family])
  const android = family === 'android'
  if (android) assert.equal(device.avd, 'Medium_Phone_API_36.1')
  else checkProfile(family, device)
  const platform = android ? target : iosTarget
  const bytes = readFileSync(join(env.VX_INTERACTION_DIR, platform + '.json'))
  assert.equal(report.fixture, sha(bytes))
  const packets = readPackets(bytes, registered)
  assert.equal(final.project, 'notes')
  assert.equal(final.generation, 2)
  assert.equal(final.state, 'ready')
  assert(Number.isInteger(pid) && pid > 0 && pid === final.pid)
  assert.match(final.session, /^[a-f0-9-]{36}$/)
  assert.equal(
    final.digest,
    packetFor(packets[1], { ...final, generation: 1 }, platform).digest
  )
  assert.deepEqual(
    checks.map(x => x.phase),
    phases
  )
  assert.equal(new Set(checks.map(x => x.capture)).size, phases.length)
  for (const [i, row] of checks.entries()) {
    const png = readFileSync(join(reports, family + '-' + row.phase + '.png'))
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(sha(png), row.capture)
    assert(row.width > 0 && row.height > 0)
    if (android) {
      assert.equal(png.readUInt32BE(16), row.width)
      assert.equal(png.readUInt32BE(20), row.height)
      assert.match(row.tree, /^[a-f0-9]{64}$/)
      continue
    }
    assert.equal(
      row.split,
      family === 'ipad' || (family === 'duo' && (i === 1 || i === 2))
    )
    assert(row.left >= 0 && row.right >= 0 && row.left + row.right < row.width)
    if (family !== 'duo') {
      const scale = family === 'iphone' ? 3 : 2
      assert.equal(png.readUInt32BE(16), row.width * scale)
      assert.equal(png.readUInt32BE(20), row.height * scale)
      continue
    }
    assert.equal(row.angle, [0, 130, 180, 0][i])
    assert.equal(duoDisplay(row), row.angle ? '3' : '1')
    checkDuoImage(row, png)
    const g = row.geometry
    assert.equal(g.pid, pid)
    assert.equal(g.generation, 1)
    assert.equal(g.width, row.width)
    assert.equal(g.height, row.height)
    assert(Number.isInteger(g.safeLeft) && g.safeLeft >= 0)
    assert(Number.isInteger(g.safeRight) && g.safeRight >= 0)
    assert(g.safeLeft + g.safeRight <= 100)
    assert(row.left >= g.safeLeft && row.right >= g.safeRight)
    assert.equal(g.contentLeft, g.safeLeft)
    assert.equal(g.contentRight, g.safeRight)
    assert.equal(g.viewport, row.width - g.safeLeft - g.safeRight)
  }
  if (family === 'duo')
    assert.deepEqual(checks.at(-1).geometry, checks[0].geometry)
  console.log(
    'PASS',
    family,
    checks.length,
    registered,
    'phases, screenshots and return to Notes'
  )
}
