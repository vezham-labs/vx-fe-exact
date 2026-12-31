import assert from 'node:assert/strict'
import test from 'node:test'

import { p95 } from '../../../vx/tools/native-kit/browser-measure.mjs'
import { verifyProbe } from '../../../vx/tools/native-kit/exact3-script.mjs'
import { fixture, keys, sampleSeries } from './measure.mjs'

test('one edited note increments the revision and preserves every other record', () => {
  const { initial, selected, expected } = fixture(1000)
  assert.equal(selected.id, 1000)
  assert.equal(expected.revision, 1001)
  assert.equal(initial.revision, 1000)
  assert.equal(initial.items.length, 1000)
  assert.equal(new Set(initial.items.map(note => note.id)).size, 1000)
  assert.deepEqual(expected.items[0], {
    ...selected,
    body: selected.body + keys,
    version: 1001
  })
  assert.equal(keys.length, 20)
  assert.deepEqual(expected.items.slice(1), initial.items.slice(0, -1))
})

test('retain three independent samples after a separate warm-up', async () => {
  const visits = []
  const result = await sampleSeries(async (count, { initial }) => {
    assert.equal(count, initial.items.length)
    assert(!visits.includes(initial))
    visits.push(initial)
    return { readyMs: visits.length }
  })
  assert.deepEqual(result.warmup, { count: 100, readyMs: 1 })
  assert.deepEqual(
    result.samples,
    [2, 3, 4].map(readyMs => ({ count: 1000, readyMs }))
  )
})

test('a missing metric, interrupted run or partial event list invalidates the series', async () => {
  for (const metrics of [
    {},
    { rss: 0 },
    { rss: NaN },
    { rss: Infinity },
    { rss: -1 },
    { rss: 1, count: 0 },
    { other: 1 }
  ]) {
    await assert.rejects(
      sampleSeries(async count => (count === 100 ? { rss: 1 } : metrics))
    )
  }
  await assert.rejects(
    sampleSeries(async () => {
      throw new Error('Interrupted')
    }),
    /Interrupted/
  )
  assert.equal(p95(Array.from({ length: 20 }, (_, i) => 20 - i)), 19)
  assert.throws(() => p95(Array(19).fill(1)))
  assert.throws(() => p95([...Array(19).fill(1), null]))
})

test('Mac samples require complete host actions, valid timings and peak RSS', () => {
  const script = {
    steps: 2,
    missed: [],
    timing: 'host',
    median_ms: 1,
    p95_ms: 3,
    max_ms: 4
  }
  const usage = '   4194304  maximum resident set size\n'
  const check = (change, stats = usage) =>
    verifyProbe(
      { script: { ...script, ...change } },
      ['first', 'second'],
      stats
    )
  assert.equal(check({}), 4194304)
  for (const bad of [
    { steps: 1 },
    { timing: 'other' },
    { missed: ['second'] },
    { median_ms: -1 },
    { p95_ms: 0 },
    { max_ms: 2 },
    { p95_ms: NaN }
  ]) {
    assert.throws(() => check(bad))
  }
  assert.throws(() => check({}, ''))
  assert.throws(() => check({}, '0 maximum resident set size'))
})
