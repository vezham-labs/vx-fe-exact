import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

import {
  exact,
  packetFor,
  target,
  updates
} from '../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  checkDuoImage,
  duoDisplay,
  exerciseTransitions,
  verifyDuoWidth,
  verifyTransitions
} from '../../../vx/tools/native-kit/testing/ios-probe.mjs'
import { largeLogic } from './exact3/android-link.mjs'
import { handoff, recoverControl } from './exact3/mobile-recovery.mjs'

const observation = generation => ({
  receipt: 'kit',
  row: { status: { generation } }
})
const wire = n => JSON.stringify(observation(n))
const reset = () =>
  Object.assign(new Error('lost reply'), { code: 'ECONNRESET' })

test('a lost reply resumes with the original request and one compilation', async () => {
  let compiled = 0
  const next = handoff(input => {
    if (input.row.status.generation === updates.length)
      return { report: { rows: [] } }
    compiled++
    return { packet: { generation: 3, payload: 'one-time' } }
  }, true)
  const delays = []
  const control = recoverControl(
    async (path, input) => {
      assert.equal(path, '/advance')
      const result = await next(JSON.stringify(input))
      if (result.drop) {
        input.receipt = 'another'
        await assert.rejects(next(JSON.stringify(input)), /exact interrupted/)
        throw reset()
      }
      assert.equal(result.cached, true)
      return result.reply
    },
    ms => delays.push(ms)
  )
  assert.deepEqual(await control('/advance', observation(2)), {
    packet: { generation: 3, payload: 'one-time' }
  })
  assert.deepEqual(delays, [300])
  assert.equal(compiled, 1)
  const { report } = await next(wire(updates.length))
  assert.deepEqual(report.reconnect, {
    observation: 2,
    generation: 3,
    retries: 1
  })
})

test('ordinary sessions retain only the last accepted observation', async () => {
  let expected = 0
  const next = handoff(({ row, receipt }) => {
    assert.equal(receipt, 'kit')
    assert.equal(row.status.generation, expected)
    return { n: ++expected }
  })
  const first = await next(wire(0))
  assert.deepEqual(await next(wire(0)), { ...first, cached: true })
  await assert.rejects(next(wire(0).replace('kit', 'bad')))
  assert.deepEqual(await next(wire(1)), { reply: { n: 2 } })
  await assert.rejects(next(wire(0)))
  assert.equal(expected, 2)
})

test('retry budget is bounded and excludes shutdown, other paths and refusals', async () => {
  for (const [path, n, error, tries] of [
    ['/advance', 1, reset(), 4],
    ['/advance', updates.length, reset(), 1],
    ['/advance', -1, reset(), 1],
    ['/begin', 1, reset(), 1],
    ['/advance', 1, Error('Bridge refused'), 1],
    [
      '/advance',
      1,
      Object.assign(Error('certificate'), { code: 'CERT_HAS_EXPIRED' }),
      1
    ]
  ]) {
    let count = 0
    const waits = []
    const send = recoverControl(
      () => {
        count++
        throw error
      },
      ms => waits.push(ms)
    )
    await assert.rejects(send(path, observation(n)), e => e === error)
    assert.equal(count, tries)
    assert.deepEqual(waits, tries === 4 ? [300, 600, 1200] : [])
  }
})

const sample = () => ({
  labels: [['Desk', '1 item left']],
  screens: ['a'.repeat(64)],
  width: 381,
  height: 678
})
test('Duo reads the hinge after each UI check and validates state at all four stops', async () => {
  const reads = []
  let angle,
    checks = 0
  const poses = await exerciseTransitions({
    fold: n => (angle = n),
    readAngle: () => angle,
    observe: method => {
      assert.equal(method, 'testPreserved')
      reads.push(angle)
      return { ...sample(), width: angle === 180 ? 951 : 381 }
    },
    assertOwned: () => checks++
  })
  assert.deepEqual(reads, [0, 130, 180, 0])
  assert.equal(checks, 8)
  for (const [i, change] of [
    [1, { measured: 0 }],
    [2, { labels: [['Desk', '0 left']] }],
    [3, { width: 951 }],
    [1, { screens: [] }]
  ]) {
    const bad = structuredClone(poses)
    Object.assign(bad[i], change)
    assert.throws(() => verifyTransitions(bad))
  }
  assert.throws(() => verifyTransitions(poses.slice(1)))
})

test('Duo restores the starting angle if it moves during observation', async () => {
  const visits = []
  let checks = 0
  await assert.rejects(
    exerciseTransitions({
      fold: n => {
        visits.push(n)
        return n
      },
      readAngle: () => 0,
      observe: sample,
      assertOwned: () => checks++
    }),
    error => error.actual === 0 && error.expected === 130
  )
  assert.equal(checks, 4)
  assert.deepEqual(visits, [0, 130, 0])
})

test('the large preview exercises the final lookup without changing the product', () => {
  const files = {
    'todo-core.ts': "const title = 'Team ' + action.title.trim()"
  }
  const code = largeLogic(files)['todo-core.ts']
  assert.match(code, /Team desk for owner 949\|Team Desk"/)
  assert.match(code, /choices\[950\]/)
  assert(!files['todo-core.ts'].includes('choices'))
  assert.throws(() => largeLogic({ 'todo-core.ts': code }))
})

test('preview packet and individual asset limits remain independent', () => {
  const prev = { state: 'ready', generation: 2, session: randomUUID() }
  const asset = (prefix, n) =>
    Buffer.from(prefix.padEnd(n, 'x')).toString('base64')
  const data = {
    project: 'todos',
    version: 3,
    engine: exact,
    target,
    plan: asset('EXPL', 32768),
    ibc: asset('IBC0', 33)
  }
  const bytes = Buffer.from(packetFor(data, prev).payload, 'base64').length
  const largest = 33 + 3 * Math.floor((49152 - bytes) / 4)
  const sized = n => ({ ...data, ibc: asset('IBC0', n) })
  const valid = packetFor(sized(largest), prev)
  assert(Buffer.from(valid.payload, 'base64').length >= 49149)
  assert.throws(() => packetFor(sized(largest + 1), prev))
  assert.throws(() => packetFor({ ...data, plan: asset('EXPL', 32769) }, prev))
})

test('Duo selects each panel from the window and rejects the wrong capture', () => {
  const outer = { width: 466, height: 678 }
  const inner = { width: 951, height: 669 }
  assert.equal(duoDisplay(outer), '1')
  assert.equal(duoDisplay(inner), '3')
  assert.throws(() => duoDisplay({ width: 222, height: 125 }))
  const header = Buffer.from(
    '89504e470d0a1a0a0000000d494844520000000000000000',
    'hex'
  )
  header.writeUInt32BE(1398, 16)
  header.writeUInt32BE(2034, 20)
  checkDuoImage(outer, header)
  assert.throws(() => checkDuoImage(inner, header))
  header.writeUInt32BE(2007, 16)
  header.writeUInt32BE(2853, 20)
  checkDuoImage(inner, header)
  header.writeUInt32BE(2853, 16)
  header.writeUInt32BE(2007, 20)
  checkDuoImage(inner, header)
  assert.throws(() => checkDuoImage(inner, Buffer.alloc(24)))
})

test('Duo full width requires visible, expanding content and restoration on close', () => {
  const poses = [0, 130, 180, 0].map(angle => ({
    ...sample(),
    requested: angle,
    measured: angle,
    width: angle === 0 ? 466 : 951,
    height: angle === 0 ? 678 : 669,
    display: angle === 0 ? '1' : '3',
    capture: 'b'.repeat(64),
    geometry: {
      width: angle === 0 ? 466 : 951,
      height: angle === 0 ? 678 : 669,
      safeLeft: 0,
      safeRight: 84,
      contentLeft: 0,
      contentRight: 84,
      viewport: angle === 0 ? 382 : 867,
      generation: 1,
      pid: 234
    },
    composer: { left: 20, right: 104 }
  }))
  verifyDuoWidth(poses)
  for (const change of [
    { width: 222, height: 125 },
    { width: 466 },
    { display: '1' },
    { capture: undefined },
    { geometry: { ...poses[1].geometry, safeRight: 0 } },
    { geometry: { ...poses[1].geometry, viewport: 382 } },
    { geometry: { ...poses[1].geometry, contentLeft: 10 } },
    { composer: { left: 20, right: 20 } },
    { composer: { left: 20, right: 485 } },
    { composer: { left: -1, right: 20 } },
    { composer: undefined }
  ]) {
    const bad = structuredClone(poses)
    Object.assign(bad[1], change)
    assert.throws(() => verifyDuoWidth(bad))
  }
  poses[3].composer.left++
  assert.throws(() => verifyDuoWidth(poses))
})
