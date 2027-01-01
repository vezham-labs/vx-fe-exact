import assert from 'node:assert/strict'
import { test } from 'node:test'

import { readPackets, transportState } from './inputs.mjs'

test('match the entire ADB serial and wait for offline transports to disappear', () => {
  const serial = 'emulator-5584'
  const other = 'List of devices attached\r\nemulator-55840\tdevice\r\n'
  assert.equal(transportState(other, serial), null)
  for (const state of ['offline', 'unauthorized', 'device']) {
    assert.equal(
      transportState(other + serial + '\t' + state + '\r\n', serial),
      state
    )
  }
  assert.throws(() => transportState(other + serial, serial), /Missing ADB/)
  assert.throws(
    () => transportState(serial + ' device\n' + serial + ' offline', serial),
    /Ambiguous ADB/
  )
})

test('require an explicit Playground selection and a clean return to Notes', () => {
  const data = {
    project: 'playground',
    packets: [{ project: 'playground' }, { project: 'notes' }]
  }
  const bytes = Buffer.from(JSON.stringify(data))
  assert.deepEqual(readPackets(bytes, 'playground'), data.packets)
  assert.throws(() => readPackets(bytes), assert.AssertionError)
  assert.throws(() => readPackets(bytes, 'other'), assert.AssertionError)
  for (const [index, project] of [
    [0, 'crm'],
    [1, 'playground']
  ]) {
    const changed = structuredClone(data)
    changed.packets[index].project = project
    assert.throws(
      () => readPackets(Buffer.from(JSON.stringify(changed)), 'playground'),
      assert.AssertionError
    )
  }
})

test('require a CRM interaction packet followed by a return to Notes', () => {
  const crm = { project: 'crm' }
  const notes = { project: 'notes' }
  const parse = data => readPackets(Buffer.from(JSON.stringify(data)))
  const packets = [crm, notes]
  assert.deepEqual(parse({ ...crm, packets }), packets)
  assert.throws(
    () => readPackets(Buffer.from('{')),
    /Invalid CRM interaction fixture JSON/
  )
  for (const input of [
    null,
    {},
    { ...notes, packets },
    ...[[crm], [crm, notes, crm], [notes, crm], [crm, crm]].map(value => ({
      ...crm,
      packets: value
    }))
  ])
    assert.throws(() => parse(input), assert.AssertionError)
})
