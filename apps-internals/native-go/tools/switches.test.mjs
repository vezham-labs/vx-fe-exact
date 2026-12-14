import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

import { checkSwitches, simulatorFamily } from './switches.mjs'

test('switch evidence binds three boots to one launch, binary, device family and session at a time', () => {
  const expected = {
    run: randomUUID(),
    family: 'iphone',
    commit: 'c'.repeat(40),
    binarySHA256: 'f'.repeat(64)
  }
  const sample = {
    run: expected.run,
    family: 'iphone',
    system: 'test fixture',
    bundle: 'app.vezham.native.go',
    commit: expected.commit,
    events: ['todos', 'inventory', 'todos'].map((project, i) => ({
      project,
      sequence: i + 1,
      pid: 23,
      binarySHA256: expected.binarySHA256,
      sessions: 1
    }))
  }
  assert.deepEqual(checkSwitches(sample, expected), sample)
  for (const override of [
    { run: randomUUID() },
    { commit: 'a'.repeat(40) },
    { family: 'simulator' },
    { family: 'ipad' },
    { events: sample.events.slice(1) },
    { bundle: 'app.vezham.todos' },
    { unexpected: 'field' }
  ]) {
    assert.throws(() => checkSwitches({ ...sample, ...override }, expected))
  }
  for (const override of [
    { pid: 24 },
    { sessions: 2 },
    { sequence: 1 },
    { binarySHA256: 'a'.repeat(64) },
    { project: 'todos' }
  ]) {
    const broken = structuredClone(sample)
    Object.assign(broken.events[1], override)
    assert.throws(() => checkSwitches(broken, expected))
  }
})

test('iPad installation needs an explicit matching simulator selection', () => {
  const prefix = 'com.apple.CoreSimulator.SimDeviceType.'
  const phone = prefix + 'iPhone-17-Pro'
  const pad = prefix + 'iPad-Pro-11-inch-M5'
  assert.equal(simulatorFamily(phone), 'iphone')
  assert.equal(simulatorFamily(pad, 'ipad'), 'ipad')
  assert.throws(() => simulatorFamily(pad))
  assert.throws(() => simulatorFamily(phone, 'ipad'))
  assert.throws(() => simulatorFamily(pad, 'tablet'))
  assert.throws(() => simulatorFamily(prefix + 'Apple-TV-4K', 'iphone'))
})
