import assert from 'node:assert/strict'

import { workshop } from '../../notes-e2e/tools/fixture.mjs'

export const keys = 'abcdefghijklmnopqrst'

// vx-bot/NOTE: Model the expected save independently of the product reducer. Compare every field and every unchanged note after reopening.
export const fixture = count => {
  assert(Number.isSafeInteger(count) && count > 1)
  const initial = workshop(count)
  const selected = initial.items.at(-1)
  const revision = count + 1
  const edited = { ...selected, version: revision, body: selected.body + keys }
  const expected = { revision, items: [edited, ...initial.items.slice(0, -1)] }
  return { initial, selected, edited, expected }
}

export const sampleSeries = async run => {
  const sample = async count => {
    const metrics = await run(count, fixture(count))
    assert(Object.keys(metrics).length > 0 && !Object.hasOwn(metrics, 'count'))
    for (const [name, value] of Object.entries(metrics))
      assert(Number.isFinite(value) && value > 0, 'Missing or invalid ' + name)
    const row = { count, ...metrics }
    console.log('PASS Notes measurement', JSON.stringify(row))
    return row
  }
  // vx-bot/NOTE: Keep warm-up separate. Never run two measurements at the same time.
  const warmup = await sample(100)
  const samples = [await sample(1000), await sample(1000), await sample(1000)]
  for (const row of samples)
    assert.deepEqual(Object.keys(row).sort(), Object.keys(warmup).sort())
  return { warmup, samples }
}
