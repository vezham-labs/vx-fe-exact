import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { test } from 'node:test'

import {
  acrossLaunches,
  drive,
  launchEnvironment,
  replay,
  selectDevice
} from './simulator.mjs'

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

test('cold reload requires a fresh agent with the previous store and fresh UUIDs', async () => {
  const visits = []
  const run = async (part, index) => {
    visits.push(launchEnvironment(index, 'suite-123'))
    return replay(part, ask)
  }
  const reload = { op: 'reload', line: 2 }
  const result = await acrossLaunches(suite(count, reload, count), run)
  assert.deepEqual(result, {
    test: 'test',
    steps: 3,
    assertions: 2,
    launches: 2
  })
  assert.equal(visits[0].EXACT_AGENT_STORAGE_FRESH, '1')
  assert(!Object.hasOwn(visits[1], 'EXACT_AGENT_STORAGE_FRESH'))
  assert.equal(visits[0].EXACT_AGENT_STORAGE, visits[1].EXACT_AGENT_STORAGE)
  assert.notEqual(visits[0].EXACT_AGENT_SEED, visits[1].EXACT_AGENT_SEED)
  await assert.rejects(acrossLaunches(suite(count, reload), run))
  await assert.rejects(
    acrossLaunches(suite(count, { ...reload, ignored: true }, count), run)
  )
  await assert.rejects(
    acrossLaunches(suite(count, reload, { ...count, value: 'wrong' }), run)
  )
  await assert.rejects(
    acrossLaunches(suite(count, reload, count), async (part, index) =>
      index ? { test: 'test', steps: 1, assertions: 0 } : run(part, index)
    )
  )
})

test('reveal and land bracket each portable input and refuse unsettled UI', async () => {
  for (const step of [
    { op: 'tap', form: 'press' },
    { op: 'key', key: 'Enter' },
    { op: 'type', text: 'value', append: false }
  ]) {
    const testCase = suite({ ...step, line: 1, target: 'count' }, count)
    const requests = []
    const send = async req => {
      requests.push(req)
      if (req.op === 'tree' || req.op === 'clock') return ask(req)
      return {}
    }
    await replay(testCase, send)
    assert.deepEqual(
      requests.map(r => r.op),
      [
        'clock',
        'tree',
        'reveal',
        step.op === 'tap' ? 'tap' : 'type',
        'clock',
        'tree'
      ]
    )
    assert.equal(requests[2].id, requests[3].id)
    assert.equal(requests[4].land, true)
    await assert.rejects(
      replay(testCase, req => (req.land ? { settled: false } : send(req))),
      /did not settle/
    )
    await assert.rejects(
      replay(testCase, req =>
        req.op === 'type' || req.op === 'tap'
          ? { delivery: 'unsupported' }
          : send(req)
      ),
      /refused/
    )
  }
})
test('the simulator socket must belong to the app process just launched', async () => {
  const fake = Readable.from([JSON.stringify({ ready: true, pid: 100 }) + '\n'])
  await assert.rejects(drive(suite(count), fake, {}, 101), /different process/)
})
