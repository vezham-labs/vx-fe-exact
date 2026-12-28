import assert from 'node:assert/strict'
import { test } from 'node:test'

import { summarizeList } from './web-list-metrics.mjs'

const trials = () =>
  [100, 120, 80].map((ms, i) => ({
    pid: 110 + i,
    chrome: 'Chrome',
    pullMs: ms,
    catchUpMs: 2 * ms,
    inputP95Ms: ms / 4,
    scrollP95Ms: ms / 5,
    rss: [1000, 1900, 2000, 1800],
    peakSampleBytes: 2000,
    rows: 1000,
    pulls: [
      '0',
      '0',
      '100',
      '200',
      '300',
      '400',
      '500',
      '600',
      '700',
      '800',
      '900',
      '999'
    ],
    attempts: 1001,
    lostReplies: 1
  }))
test('React workspace measurement reports the middle of three complete attempts', () => {
  assert.deepEqual(summarizeList(trials()), {
    pullMs: 100,
    catchUpMs: 200,
    inputP95Ms: 25,
    scrollP95Ms: 20,
    peakSampleBytes: 2000
  })
})
test('React list evidence requires a complete feed, retry, memory samples and independent browser processes', () => {
  assert.throws(() => summarizeList(trials().slice(1)))
  for (const patch of [
    { pid: 110 },
    { chrome: 'other' },
    { attempts: 1000 },
    { lostReplies: 0 },
    { rows: 999 },
    { pulls: trials()[0].pulls.slice(1) },
    { rss: [2000] },
    { peakSampleBytes: 1800 },
    { rss: [0, 2000, 1900, 1500] },
    { inputP95Ms: NaN },
    { scrollP95Ms: 0 },
    { catchUpMs: Infinity }
  ]) {
    const data = trials()
    Object.assign(data[1], patch)
    assert.throws(() => summarizeList(data))
  }
})
