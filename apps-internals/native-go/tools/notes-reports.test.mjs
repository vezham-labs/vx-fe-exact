import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { duo, labFamilies } from './lab/jobs.mjs'
import { verifyNotesReports } from './lab/notes-reports.mjs'
import { fixture } from './lab/source.mjs'
import { hash, pin } from './previews.mjs'

const layout = (width, accessibilityTextSize = false) => ({
  width,
  accessibilityTextSize,
  split: width >= 620 && !accessibilityTextSize
})
const targets = {
  iphone: { model: 'iPhone 17 Pro' },
  ipad: { model: 'iPad Pro 11-inch (M5)' },
  android: { avd: 'Medium_Phone_API_36.1', api: '36', os: '16' },
  duo
}

const makeReport = (family, i) => {
  const editor = { saved: true, layouts: [layout(382)] }
  if (family === 'ipad')
    editor.layouts = [layout(834), layout(834, true), layout(834)]
  if (family === 'duo')
    editor.poses = [0, 130, 180, 0].map(angle => ({
      requested: angle,
      angle,
      inner: angle > 0,
      ready: true,
      posture: angle === 130 ? 'folded' : 'continuous',
      segments: angle === 130 ? 2 : 1,
      ...layout(angle ? 867 : 382),
      draftRetained: true,
      saveEnabled: true
    }))
  return {
    family,
    editor,
    project: 'notes',
    pid: 1,
    id: String(i).repeat(32),
    run: '5',
    installedSHA256: 'a'.repeat(64),
    shutdown: true,
    retained: true,
    finishedAt: new Date(0).toISOString(),
    counts: ['0 notes', 'Live 1 note', 'Live 7 notes', '0 notes'],
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3',
    ...targets[family]
  }
}

test('Notes needs four distinct matching lab jobs, current sources, large text and a working fold cycle', t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-notes-reports-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const kits = join(root, 'kits.json')
  const copy = fixture('notes')
  t.after(copy.close)
  for (const n of [1, 2, 3]) copy.advance(n)
  const write = (file, value) =>
    writeFileSync(join(root, file + '.json'), JSON.stringify(value))
  const checksums = {},
    manifest = {}
  const stage = (family, change) => {
    const report = makeReport(family, labFamilies.indexOf(family))
    const local = {
      source: structuredClone(copy.versions),
      confirmed: 4,
      exact: pin
    }
    change?.(report, local)
    manifest[family] = { run: '5', digest: 'a'.repeat(64) }
    checksums[family] = hash(JSON.stringify(report, null, 2) + '\n')
    write(family, { ...report, ...local })
    write('checksums', checksums)
    write('kits', manifest)
  }
  const verify = () => verifyNotesReports(root, kits)
  for (const family of labFamilies) stage(family)
  assert.equal(verify().revisions, 16)
  write('checksums', { ...checksums, iphone: '0'.repeat(64) })
  assert.throws(verify, /mini digest/)
  for (const [family, change] of [
    ['ipad', r => r.editor.layouts.splice(1, 1)],
    ['duo', r => Object.assign(r.editor.poses[3], { draftRetained: false })],
    ['android', r => Object.assign(r, { run: '9' })],
    ['iphone', r => Object.assign(r, { project: 'reminders' })],
    ['iphone', r => Object.assign(r, { id: '1'.repeat(32) })],
    ['iphone', (_, m) => Object.assign(m.source[1], m.source[0])],
    ['iphone', (_, m) => Object.assign(m, { confirmed: 3 })]
  ]) {
    stage(family, change)
    assert.throws(verify)
    stage(family)
  }
  assert.equal(verify().targets, 4)
  rmSync(join(root, 'android.json'))
  assert.throws(verify, /ENOENT/)
})
