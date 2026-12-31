import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { verifyKit } from '../native-kit/exact3-kit.mjs'
import { verifyMobileReports } from './exact3-mobile-evidence.mjs'
import { verifyStartupSeed } from './mobile-start.mjs'

// vx-bot/NOTE: Exact records the content viewport at launch. XCTest observes
// the outside window after typing. Duo has horizontal insets even in portrait.
export const checkViewport = (viewport, row, baseline, folded) => {
  assert.deepEqual(viewport, baseline)
  assert.equal(viewport.length, 4)
  const [x, y, width, height] = viewport
  assert(
    viewport.every(Number.isFinite) &&
      x >= 0 &&
      y >= 0 &&
      width > 0 &&
      height > 0
  )
  assert(y + height <= row.height && x + width <= row.width)
  if (folded) {
    assert.equal(row.width, folded.width)
    assert.equal(row.height, folded.height)
  } else assert.equal(width, row.width)
}

const positive = n => Number.isSafeInteger(n) && n > 0
const read = path => {
  const stat = lstatSync(path)
  assert(stat.isFile() && stat.size > 0 && stat.size <= 160 * 1024)
  return JSON.parse(readFileSync(path, 'utf8'))
}

export const draftStats = (
  product,
  launches,
  rows,
  baseline = launches[0]?.viewport,
  folded
) => {
  assert(['notes', 'todos'].includes(product))
  assert.equal(launches.length, 3)
  assert.equal(rows.length, 3)
  const pids = new Set()
  const trees = new Set()
  const results = rows.map((row, index) => {
    const { label, pid, treeSHA256, viewport, launchProxyMs } = launches[index]
    assert.equal(label, 'draft-' + (index + 1))
    assert(positive(pid) && pid > 1 && !pids.has(pid))
    pids.add(pid)
    assert.match(treeSHA256, /^[a-f0-9]{64}$/)
    assert(!trees.has(treeSHA256))
    trees.add(treeSHA256)
    assert(Number.isFinite(launchProxyMs) && launchProxyMs > 0)
    assert.equal(row.label, label)
    assert.equal(row.pid, pid)
    assert.equal(row.seedSHA256, rows[0].seedSHA256)
    assert.match(row.seedSHA256, /^[a-f0-9]{64}$/)
    assert(positive(row.width) && positive(row.height))
    assert.equal(row.width, rows[0].width)
    assert.equal(row.height, rows[0].height)
    assert.equal(row.split, product === 'notes' && row.width >= 620)
    checkViewport(viewport, row, baseline, folded)
    const { rss } = row
    assert(Array.isArray(rss) && rss.length >= 10 && rss.length < 1024)
    let last = -1,
      peak = 0
    for (const sample of rss) {
      assert(Array.isArray(sample) && sample.length === 2)
      const [ms, size] = sample
      assert(Number.isSafeInteger(ms) && ms > last && positive(size))
      assert(ms - last <= 1500, 'Incomplete memory sampling')
      peak = Math.max(peak, size)
      last = ms
    }
    const timing = readTrace(product, row)
    assert(last >= timing.finishedMs, 'Memory trace stopped early')
    return { ...timing, maxObservedRssKiB: peak }
  })
  const values = results.map(r => r.inputMs)
  return {
    trials: results.length,
    medianAutomationMs: [...values].sort((a, b) => a - b)[1],
    minAutomationMs: Math.min(...values),
    maxAutomationMs: Math.max(...values),
    maxObservedRssKiB: Math.max(...results.map(r => r.maxObservedRssKiB)),
    samples: rows.reduce((n, r) => n + r.rss.length, 0)
  }
}

const verifyDraft = (env, report) => {
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_LAB_REPORTS: reports,
    VX_LAB_FAMILY: family
  } = env
  assert(['iphone', 'ipad', 'duo'].includes(family))
  assert.equal(report.kind, 'ios-draft')
  assert.equal(new Date(report.utc).toISOString(), report.utc)
  assert.match(env.VX_OBSERVER_SHA256 ?? '', /^[a-f0-9]{64}$/)
  assert.equal(report.tool, env.VX_OBSERVER_SHA256)
  const { product, target } = verifyKit(dir, name, receipt)
  assert.equal(target, 'ios')
  assert.equal(report.product, product)
  verifyMobileReports(dir, name, receipt, reports)
  const recovered = read(join(reports, family + '-' + product + '.json'))
  for (const key of [
    'kit',
    'receipt',
    'device',
    'fingerprint',
    'bundle',
    'packageSHA256'
  ])
    assert.deepEqual(report[key], recovered[key], 'Different recovery ' + key)
  const baseline = recovered.launches[0].viewport
  let folded
  if (family === 'duo') {
    const fold = read(join(reports, 'fold-' + product + '.json'))
    assert.deepEqual(fold.launches[0].viewport, baseline)
    folded = fold.poses[0]
    assert.equal(folded.requested, 0)
  }
  const stats = draftStats(
    product,
    report.launches,
    report.rows,
    baseline,
    folded
  )
  verifyStartupSeed(
    report.rows[0],
    product,
    env.VX_NOTES_SEED_SHA256,
    env.VX_IOS_SQLITE_VERSION
  )
  return { name, family, stats }
}

// vx-bot/NOTE: Measure XCTest's twelve-character event through its return to the
// next query. This includes key synthesis. The later field and button assertions
// establish correctness but their one-second poll is outside this interval.
const readTrace = (product, row) => {
  const notes = product === 'notes'
  const method = notes ? 'testBeginNotes' : 'testBeginTodos'
  const field = notes ? 'title' : 'new-todo'
  const action = notes ? 'save' : 'add'
  const bundle = notes
    ? 'app.vezham.notes.exact3'
    : 'app.vezham.todos.exact3.connected'
  const { trace } = row
  assert.equal(row.method, method)
  assert(Array.isArray(trace) && trace.every(s => typeof s === 'string'))
  const marker =
    'VX_DRAFT width=' +
    row.width +
    ' height=' +
    row.height +
    ' split=' +
    row.split
  assert.deepEqual(
    trace.filter(s => s.startsWith('VX_DRAFT ')),
    [marker]
  )
  assert.equal(trace.at(-1), '** TEST EXECUTE SUCCEEDED **')
  assert(
    trace
      .at(-2)
      .startsWith("Test Case '-[Observe.Observe " + method + "]' passed (")
  )
  const label = "Type 'Vezham draft' into \"" + field + '" TextField'
  const start = trace.findIndex(line => line.endsWith(' ' + label))
  assert(start >= 0 && trace.filter(l => l.includes('Type ')).length === 1)
  assert(trace.indexOf(marker) > start)
  const events = trace.slice(start, trace.indexOf(marker)).map(line => {
    const found = /^\s*t =\s+(\d+\.\d{2})s\s+(.+)$/.exec(line)
    assert(found, 'Expected a timed XCTest event')
    return { ms: Math.round(Number(found[1]) * 1000), name: found[2] }
  })
  assert(
    events.every(
      ({ ms }, i) => Number.isSafeInteger(ms) && (!i || ms >= events[i - 1].ms)
    )
  )
  const index = events.findIndex(e => e.name === 'Synthesize event')
  assert(
    index > 0 && events.filter(e => e.name === 'Synthesize event').length === 1
  )
  assert.equal(events[index + 1]?.name, 'Wait for ' + bundle + ' to idle')
  assert.equal(
    events[index + 2]?.name,
    'Waiting 5.0s for Any (First Match) to exist'
  )
  const later = events.slice(index + 3)
  assert(later.some(e => e.name === 'Find the "' + field + '" TextField'))
  assert.equal(later.at(-1)?.name, 'Find the "' + action + '" Button')
  const inputMs = events[index + 2].ms - events[index].ms
  assert(positive(inputMs))
  return { inputMs, finishedMs: later.at(-1).ms }
}

if (import.meta.main) {
  assert.equal(process.argv.length, 2)
  console.log(verifyDraft(process.env, read(process.env.VX_IOS_DRAFT_REPORT)))
}
