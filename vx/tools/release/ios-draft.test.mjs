import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { hash } from '../native-kit/exact3-payload.mjs'
import { draftTrace, observerDigest } from './ios-draft-lab.mjs'
import { checkViewport, draftStats } from './ios-draft.mjs'

const series = () => {
  const rows = [40, 45, 41].map((delta, i) => ({
    pid: 720 + i,
    label: 'draft-' + (i + 1),
    seedSHA256: hash('sample'),
    width: 402,
    height: 874,
    split: false,
    method: 'testBeginNotes',
    rss: Array.from({ length: 30 }, (_, j) => [
      160 * j + 4,
      10000 + 100 * i + j
    ]),
    trace: [
      ' t = 1.00s Type \'Vezham draft\' into "title" TextField',
      ' t = 1.20s     Synthesize event',
      ' t = 1.' +
        String(delta + 20) +
        's     Wait for app.vezham.notes.exact3 to idle',
      ' t = 1.' +
        String(delta + 20) +
        's Waiting 5.0s for Any (First Match) to exist',
      ' t = 2.80s Find the "title" TextField',
      ' t = 2.90s Find the "save" Button',
      'VX_DRAFT width=402 height=874 split=false',
      "Test Case '-[Observe.Observe testBeginNotes]' passed (3.000 seconds).",
      '** TEST EXECUTE SUCCEEDED **'
    ]
  }))
  const launches = rows.map(({ pid, label }) => ({
    pid,
    label,
    treeSHA256: hash(label),
    viewport: [0, 62, 402, 778],
    launchProxyMs: 123
  }))
  return { launches, rows }
}

test('draft timings count synthesis through XCTest idle, excluding the later readback poll', () => {
  const { launches, rows } = series()
  assert.deepEqual(draftStats('notes', launches, rows), {
    trials: 3,
    medianAutomationMs: 410,
    minAutomationMs: 400,
    maxAutomationMs: 450,
    maxObservedRssKiB: 10229,
    samples: 90
  })
})

test('reject incomplete or mixed app, process, seed and memory evidence', () => {
  const { launches, rows } = series()
  assert.throws(() => draftStats('todos', launches, rows))
  assert.throws(() => draftStats('notes', launches, rows.slice(1)))
  for (const change of [
    sample => sample.rows[1].pid++,
    sample => {
      sample.rows[1].pid = sample.launches[1].pid = 720
    },
    sample => {
      sample.launches[1].treeSHA256 = sample.launches[0].treeSHA256
    },
    sample => {
      sample.rows[1].seedSHA256 = hash('different')
    },
    sample => {
      sample.rows[1].split = true
    },
    sample => {
      sample.rows[1].rss[2][1] = -1
    },
    sample => sample.rows[1].rss.splice(2, 12),
    sample => sample.rows[1].rss.splice(11),
    sample => {
      sample.rows[1].rss[3][0] = 4
    },
    sample => {
      sample.launches[1].viewport[2] = 400
    }
  ]) {
    const input = series()
    change(input)
    assert.throws(() => draftStats('notes', input.launches, input.rows))
  }
})

test('reject missing, duplicated, failed, mislabeled or unordered XCTest events', () => {
  const { launches, rows } = series()
  const original = rows[1].trace
  for (const bad of [
    ...original.map((_, i) => original.filter((__, index) => index !== i)),
    [...original.slice(0, 1), ...original],
    original.map(s => s.replace('1.20s', '2.10s')),
    original.map(s => s.replace('passed', 'failed')),
    original.map(s => s.replace('Vezham draft', 'Not the expected title')),
    original.map(s => s.replace('width=402', 'width=403')),
    original.map(s => s.replace('save', 'add'))
  ]) {
    rows[1].trace = bad
    assert.throws(() => draftStats('notes', launches, rows))
  }
})

test('use separate launch and folded window evidence on Duo', () => {
  const window = { width: 466, height: 678 }
  const content = [0, 0, 382, 644]
  checkViewport(content, window, content, window)
  assert.throws(() => checkViewport(content, window, content))
  assert.throws(() => checkViewport(content, window, [0, 0, 466, 644], window))
  assert.throws(() =>
    checkViewport(content, window, content, { width: 951, height: 678 })
  )
  assert.throws(() =>
    checkViewport([0, 38, 382, 644], window, [0, 38, 382, 644], window)
  )
})

test('the observer filters the lab log, requires one readback and rejects failed tests', () => {
  const { trace, method, split, width, height } = series().rows[0]
  const stdout = ['Other runner details', ...trace].join('\n')
  assert.deepEqual(draftTrace(stdout, method), { trace, split, width, height })
  assert.throws(() => draftTrace(stdout.replace('passed', 'failed'), method))
  assert.throws(() => draftTrace(stdout + '\n' + stdout, method))
  assert.throws(() => draftTrace(stdout, 'testBeginTodos'))
})

test('pin the test instructions as well as the observer executable', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-observer-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'Observe.xctestrun')
  writeFileSync(path, 'selected test')
  writeFileSync(join(dir, 'Observe'), 'test binary')
  const original = observerDigest(dir)
  writeFileSync(path, 'other test')
  assert.notEqual(observerDigest(dir), original)
})
