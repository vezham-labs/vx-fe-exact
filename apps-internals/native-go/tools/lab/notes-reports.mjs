import assert from 'node:assert/strict'
import { isAbsolute, join } from 'node:path'

import { hash, json, pin } from '../previews.mjs'
import { checkFolds } from './duo.mjs'
import { checkDuoReport, labFamilies, pinnedKit } from './jobs.mjs'
import { fixture } from './source.mjs'

const revisions = () => {
  const copy = fixture('notes')
  try {
    for (const next of [1, 2, 3]) copy.advance(next)
    return copy.versions
  } finally {
    copy.close()
  }
}

const checkTarget = report => {
  const { family, model, runtime, editor } = report
  if (family === 'android') {
    assert.equal(report.avd, 'Medium_Phone_API_36.1')
    assert.equal(report.api, '36')
    assert.equal(report.os, '16')
  } else if (family === 'duo') {
    checkDuoReport(report)
    checkFolds(editor.poses)
    assert.equal(editor.poses[0].width, editor.layouts[0].width)
  } else {
    assert.equal(
      model,
      family === 'ipad' ? 'iPad Pro 11-inch (M5)' : 'iPhone 17 Pro'
    )
    assert.equal(runtime, 'com.apple.CoreSimulator.SimRuntime.iOS-26-3')
  }

  const tablet = family === 'ipad'
  assert.deepEqual(
    editor.layouts.map(l => l.accessibilityTextSize),
    tablet ? [false, true, false] : [false]
  )
  for (const { width, split, accessibilityTextSize } of editor.layouts) {
    assert(Number.isFinite(width) && width > 0)
    assert.equal(width >= 620, tablet)
    assert.equal(split, tablet && !accessibilityTextSize)
  }
}

export const verifyNotesReports = (dir, kits) => {
  assert(
    dir && isAbsolute(dir),
    'Set VX_LAB_REPORTS to the absolute Notes report directory'
  )
  const checksums = json(join(dir, 'checksums.json'))
  const expected = revisions()
  const jobs = new Set()
  for (const family of labFamilies) {
    const kit = pinnedKit(family, kits)
    const { source, confirmed, exact, recoveredRevision, ...report } = json(
      join(dir, family + '.json')
    )
    // vx-bot/NOTE: The mini writes checked.json before the developer Mac attaches revision metadata.
    assert.equal(
      hash(JSON.stringify(report, null, 2) + '\n'),
      checksums[family],
      family + ' mini digest'
    )
    if (recoveredRevision !== undefined) {
      assert.equal(family, 'android')
      assert.equal(recoveredRevision, 2)
    }
    assert.equal(report.family, family)
    assert.equal(report.project, 'notes')
    assert.equal(report.installedSHA256, kit.digest)
    assert.equal(report.run, kit.run)
    assert.equal(exact, pin)
    assert.equal(confirmed, 4)
    assert.deepEqual(source, expected, family + ' source revisions')
    assert.match(report.id, /^[a-f0-9]{32}$/)
    assert(!jobs.has(report.id), 'Duplicate lab job')
    jobs.add(report.id)
    assert.equal(new Date(report.finishedAt).toISOString(), report.finishedAt)
    assert(Number.isSafeInteger(report.pid) && report.pid > 0)
    assert.equal(report.shutdown, true)
    assert.equal(report.retained, true)
    assert.equal(report.editor.saved, true)
    assert.deepEqual(report.counts, [
      '0 notes',
      'Live 1 note',
      'Live 7 notes',
      '0 notes'
    ])
    checkTarget(report)
  }
  return {
    targets: jobs.size,
    revisions: jobs.size * expected.length,
    source: expected[0]
  }
}

if (import.meta.main) {
  const result = verifyNotesReports(
    process.env.VX_LAB_REPORTS,
    process.env.VX_LAB_KITS
  )
  console.log('PASS live Notes reports', JSON.stringify(result))
}
