import assert from 'node:assert/strict'

export const taskCount = 1000
const fields = [
  'pullMs',
  'catchUpMs',
  'inputP95Ms',
  'scrollP95Ms',
  'peakSampleBytes'
]
const offsets = [
  '0',
  ...Array.from({ length: 10 }, (_, i) => String(i * 100)),
  '999'
]

// vx-bot/NOTE: Sign-in proves access to the first page. Sync starts again at zero.
// The last pull follows the offline change and its single retried acknowledgement.
export const summarizeList = samples => {
  assert.equal(samples.length, 3)
  assert.equal(new Set(samples.map(row => row.pid)).size, samples.length)
  assert.equal(new Set(samples.map(row => row.chrome)).size, 1)
  for (const sample of samples) {
    assert(Number.isSafeInteger(sample.pid) && sample.pid > 0 && sample.chrome)
    assert.equal(sample.rows, taskCount)
    assert.equal(sample.attempts, taskCount + 1)
    assert.equal(sample.lostReplies, 1)
    assert.deepEqual(sample.pulls, offsets)
    assert.equal(sample.rss.length, 4)
    assert(sample.rss.every(value => Number.isSafeInteger(value) && value > 0))
    assert.equal(sample.peakSampleBytes, Math.max(...sample.rss))
    assert(fields.every(key => Number.isFinite(sample[key]) && sample[key] > 0))
  }
  return Object.fromEntries(
    fields.map(field => [
      field,
      samples.map(row => row[field]).sort((a, b) => a - b)[1]
    ])
  )
}
