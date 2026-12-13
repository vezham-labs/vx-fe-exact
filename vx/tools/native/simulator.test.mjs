import assert from 'node:assert/strict'
import { test } from 'node:test'

import { replay, selectDevice } from './simulator.mjs'

const phone = {
  name: 'Phone',
  udid: 'first',
  isAvailable: true,
  state: 'Booted',
  deviceTypeIdentifier: 'iPhone-16'
}
const other = { ...phone, udid: 'second' }
const runtime = 'com.apple.CoreSimulator.SimRuntime.iOS-27-1'

test('selects one booted phone or a specific available simulator', () => {
  assert.equal(selectDevice({ [runtime]: [phone] }).udid, 'first')
  assert.throws(() => selectDevice({ [runtime]: [phone, other] }))
  assert.equal(
    selectDevice({ [runtime]: [phone, other] }, 'second').udid,
    'second'
  )
  assert.throws(() =>
    selectDevice({ [runtime]: [{ ...phone, isAvailable: false }] }, 'first')
  )
})

const suite = (...steps) => ({
  tests: [{ name: 'test', steps }],
  properties: []
})
const count = { op: 'expect-text', target: 'count', value: '0 items left' }
const ask = async ({ op }) => {
  if (op === 'clock') return { settled: true }
  if (op === 'tree')
    return { nodes: [{ id: 1, props: { testId: 'count', text: count.value } }] }
  if (op === 'state') return { resources: { listData: { items: [] } } }
  throw new Error('unexpected request')
}

test('checks both native text and resource state', async () => {
  const result = await replay(
    suite(count, {
      op: 'expect-state',
      comparison: 'equal',
      name: 'listData.items',
      value: []
    }),
    ask
  )
  assert.equal(result.assertions, 2)
  await assert.rejects(replay(suite({ ...count, value: 'wrong' }), ask))
})

test('never promotes skipped, empty, unsupported or unsettled tests', async () => {
  await assert.rejects(replay(suite(), ask))
  await assert.rejects(
    replay(suite(count, { op: 'reload', target: 'count' }), ask),
    /Unsupported/
  )
  await assert.rejects(
    replay(suite(count), async () => ({ settled: false })),
    /settle/
  )
  const skipped = suite(count)
  skipped.tests[0].skip = true
  await assert.rejects(replay(skipped, ask))
})
