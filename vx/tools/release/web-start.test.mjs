import assert from 'node:assert/strict'
import { test } from 'node:test'

import { clients, schedule, summarize } from './web-start-metrics.mjs'

const launches = () =>
  schedule.map((client, i) => ({
    client,
    browser: 'Chrome',
    pid: i + 100,
    type: 'navigate',
    transferSize: 300,
    workerStart: 0,
    redirectCount: 0,
    paintMs: 8,
    controlMs: 10,
    launchMs: 200 + i,
    editorMs: 260,
    inputP95Ms: 20,
    rssBytes: 9000
  }))

test('cold starts cover every client once per round and once per starting position', () => {
  const medians = summarize(launches())
  for (const [i, client] of clients.entries()) {
    assert.deepEqual(
      schedule.slice(4 * i, 4 * i + 4).toSorted(),
      clients.toSorted()
    )
    assert.deepEqual(
      schedule.filter((_, n) => n % 4 === i).toSorted(),
      clients.toSorted()
    )
    const values = launches()
      .filter(row => row.client === client)
      .map(row => row.launchMs)
    assert.equal(medians[client].launchMs, (values[1] + values[2]) / 2)
  }
})

test('refuse incomplete and reused launches, cached navigation and invalid samples', () => {
  assert.throws(() => summarize(launches().slice(1)), /complete rotations/)
  for (const change of [
    { pid: 101 },
    { browser: 'other' },
    { transferSize: 0 },
    { workerStart: 3 },
    { redirectCount: 1 },
    { type: 'reload' },
    { paintMs: NaN },
    { rssBytes: Infinity },
    { inputP95Ms: 0 },
    { controlMs: 215 },
    { editorMs: 160 }
  ]) {
    const rows = launches()
    Object.assign(rows[0], change)
    assert.throws(() => summarize(rows))
  }
})
