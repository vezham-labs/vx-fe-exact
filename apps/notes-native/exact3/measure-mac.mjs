import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { withRecoveryCopy } from '../../../vx/tools/release/exact3-recovery.mjs'
import { database, state } from '../tools/store.mjs'
import { keys, sampleSeries } from './measure.mjs'

export const verifyProbe = (report, steps, resourceUsage) => {
  const { script } = report
  assert(!Object.hasOwn(report, 'transport'))
  assert.deepEqual(script.missed, [])
  assert.equal(script.steps, steps.length)
  assert.equal(script.timing, 'host')
  assert(
    [script.median_ms, script.p95_ms, script.max_ms].every(
      n => Number.isFinite(n) && n >= 0
    )
  )
  assert(script.median_ms <= script.p95_ms && script.p95_ms <= script.max_ms)
  const match = resourceUsage.match(
    /^\s*(\d+)\s+maximum resident set size\s*$/m
  )
  assert(match, 'Missing process RSS from /usr/bin/time')
  const peakRssBytes = Number(match[1])
  assert(Number.isSafeInteger(peakRssBytes) && peakRssBytes > 0)
  return peakRssBytes
}

const probe = (binary, store, steps) => {
  const dir = mkdtempSync(join(store.home, 'run-'))
  const file = join(dir, 'probe.json')
  const started = performance.now()
  const result = spawnSync(
    '/usr/bin/time',
    [
      '-l',
      binary,
      '--exact-background',
      '--exact-settings-dir',
      join(dir, 'settings'),
      '--exact-probe',
      file,
      '--exact-exit-after-probe',
      '--exact-script',
      steps.join(';')
    ],
    {
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        TMPDIR: dir,
        LC_ALL: 'C',
        VX_NOTES_DATABASE: store.file,
        EXACT_FEEDBACK: '0'
      },
      encoding: 'utf8',
      timeout: 60000
    }
  )
  const durationMs = performance.now() - started
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(readFileSync(file))
  const peakRssBytes = verifyProbe(report, steps, result.stderr)
  return { report, durationMs, peakRssBytes }
}
const mounted = (report, count, edge) => {
  const titles = report.texts.filter(t => t.startsWith('Workshop '))
  assert(titles.includes('Workshop ' + edge), 'Missing row ' + edge)
  assert(titles.length < count && new Set(titles).size === titles.length)
  assert(report.texts.includes(count + ' notes'))
  return titles.length
}

const measure = (
  binary,
  home,
  count,
  { initial, selected, edited, expected }
) => {
  const store = { home, file: join(home, 'notes.db') }
  database(
    store,
    db => {
      db.exec(
        'CREATE TABLE notebook(id INTEGER PRIMARY KEY,body TEXT NOT NULL)'
      )
      db.prepare('INSERT INTO notebook VALUES(1,?)').run(
        JSON.stringify(initial)
      )
    },
    true
  )
  const ready = ['wait-for:ready:15000', 'wait-for:edit-' + count + ':15000']
  const launch = steps => probe(binary, store, [...ready, ...steps])
  const start = launch([])
  const mountedFirst = mounted(start.report, count, count)
  const scroll = Array.from(
    { length: 60 },
    (_, i) =>
      'scroll:note-list:' +
      (i === 59 ? 999999 : Math.round(((i + 1) * 120 * count) / 60))
  )
  const end = launch([
    ...scroll,
    'scroll-settle:note-list',
    'wait:350',
    'wait-for:edit-1:9000'
  ])
  const mountedLast = mounted(end.report, count, 1)
  assert(end.report.scroll_posted > 0)
  assert.deepEqual(state(store, 0), initial)
  const open = ['press:edit-' + count, 'wait-for:body:12000']
  const edits = Array.from(
    keys,
    (_, i) => 'type:body:' + selected.body + keys.slice(0, i + 1)
  )
  const save = launch([
    ...open,
    ...edits,
    'press:save',
    'wait-for:status:12000',
    'wait-for:ready:12000',
    'wait:280'
  ])
  assert(save.report.texts.includes('Saved'))
  assert.deepEqual(state(store, 1), expected)
  const restart = launch(open)
  assert(
    restart.report.texts.includes(edited.body),
    'Saved body missing after restart'
  )
  assert.deepEqual(state(store, 1), expected)
  return {
    firstFrameMs: start.report.launch_ms,
    readyProbeMs: start.durationMs,
    scrollDispatchP95Ms: end.report.script.p95_ms,
    editorDispatchP95Ms: save.report.script.p95_ms,
    peakRssBytes: Math.max(
      ...[start, end, save, restart].map(run => run.peakRssBytes)
    ),
    mountedFirst,
    mountedLast
  }
}

export const measureRelease = (folder, proof) =>
  withRecoveryCopy(folder, proof, 'notes', async app => {
    const binary = join(app, 'Contents/MacOS/VezhamNotes')
    return sampleSeries((count, book) => {
      const home = realpathSync(mkdtempSync(join(folder, 'notebook-')))
      try {
        return measure(binary, home, count, book)
      } finally {
        rmSync(home, { recursive: true, force: true })
      }
    })
  })
