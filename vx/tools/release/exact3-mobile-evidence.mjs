import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { verifyKit } from '../native-kit/exact3-kit.mjs'

const digest = /^[0-9a-f]{64}$/
const steps = {
  notes: ['opened', 'edited', 'trashed', 'restored', 'refused'],
  todos: ['offline', 'lost', 'member', 'other', 'replay', 'reopen']
}
const devices = {
  iphone: 'iPhone-17-Pro',
  ipad: 'iPad-Pro-11-inch-M5-12GB',
  duo: 'iPhone-Duo'
}

const checkStorage = (product, storage) => {
  if (product === 'todos') {
    assert.deepEqual(storage, {
      verified: 'closed-copies-and-go',
      attempts: 2,
      receipts: 1,
      cursor: 1
    })
    return
  }
  assert.equal(storage.verified, 'notes-sqlite-copies-only')
  assert.equal(storage.revision, 5)
  const copies = storage.sha256
  const names = [
    'seed',
    'opened',
    'edited',
    'pinned',
    'trashed',
    'restored',
    'newer',
    'refused'
  ]
  for (const name of names) assert.match(copies[name], digest)
  assert.equal(copies.seed, copies.opened)
  assert.equal(copies.newer, copies.refused)
  assert.equal(new Set(names.map(name => copies[name])).size, 6)
}

const checkFold = (product, report) => {
  assert.equal(report.original, 0)
  assert.deepEqual(
    report.poses.map(p => p.requested),
    [0, 130, 180, 0]
  )
  const [closed, flex, open, back] = report.poses
  assert(open.width > closed.width && closed.width > 0)
  assert.equal(flex.width, open.width)
  assert.equal(back.width, closed.width)
  for (const p of report.poses) {
    assert(Number.isFinite(p.got) && Math.abs(p.requested - p.got) < 2)
    assert.equal(p.draftRetained, true)
    assert.equal(p.actionEnabled, true)
    assert.equal(p.split, product === 'notes' && p.requested !== 0)
  }
}

// vx-bot/NOTE: Verify the trusted lab reports against the reviewed Actions inputs. The caller authenticates the lab.
export const verifyMobileReports = (dir, name, receipt, reports) => {
  const kit = verifyKit(dir, name, receipt)
  const { product, target, bundle } = kit
  const android = target === 'android'
  const families = android ? ['android'] : ['iphone', 'ipad', 'duo', 'fold']
  let recoveryLaunches = 0
  let duo
  for (const family of families) {
    const file = join(reports, family + '-' + product + '.json')
    const stat = lstatSync(file)
    assert(
      stat.isFile() && stat.size <= 256 * 1024,
      'Expected a regular lab report'
    )
    const r = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(r.kit, name)
    assert.equal(r.receipt, receipt)
    assert.equal(r.bundle, bundle)
    const fold = family === 'fold'
    const labels = fold ? ['draft-fold'] : steps[product]
    assert.deepEqual(
      r.launches.map(l => l.label),
      labels
    )
    assert.equal(
      new Set(r.launches.map(l => String(l.pid))).size,
      labels.length
    )
    if (android) {
      assert.equal(r.api, '36')
      assert.match(r.serial, /^emulator-\d+$/)
      assert.match(r.system, /arm64.*:16\//)
    } else {
      assert.equal(r.packageSHA256, kit.sha256)
      assert.equal(r.fingerprint, kit.appSHA256)
      const model = fold ? 'duo' : family
      assert.equal(r.device.family, model)
      assert.equal(
        r.device.deviceType,
        'com.apple.CoreSimulator.SimDeviceType.' + devices[model]
      )
      assert.match(
        r.device.runtime,
        /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-\d+-\d+(-\d+)?$/
      )
      if (family === 'duo') duo = r.device
      if (fold) assert.deepEqual(r.device, duo)
    }
    for (const launch of r.launches) {
      assert.match(String(launch.pid), /^[1-9]\d*$/)
      if (android) {
        assert.match(launch.start, /^Status: ok$/m)
        assert(launch.start.includes('Activity: ' + bundle + '/'))
        assert(Number.isSafeInteger(launch.frames) && launch.frames > 0)
      } else {
        assert.match(launch.treeSHA256, digest)
        assert(
          Number.isFinite(launch.launchProxyMs) && launch.launchProxyMs > 0
        )
      }
    }
    if (fold) checkFold(product, r)
    else {
      checkStorage(product, r.storage)
      recoveryLaunches += labels.length
    }
  }
  return { name, recoveryLaunches, foldRuns: android ? 0 : 1 }
}

if (import.meta.main) {
  const { VX_KIT_DIR, VX_KIT_NAME, VX_KIT_RECEIPT_SHA256 } = process.env
  const reports = process.argv[2] ?? process.env.VX_LAB_REPORTS
  assert(
    reports && process.argv.length <= 3,
    'Set VX_LAB_REPORTS to the private lab report directory'
  )
  console.log(
    verifyMobileReports(VX_KIT_DIR, VX_KIT_NAME, VX_KIT_RECEIPT_SHA256, reports)
  )
}
