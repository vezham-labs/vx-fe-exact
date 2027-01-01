import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { appNodes } from '../../../vx/tools/native-kit/android-accessibility.mjs'
import {
  bundle,
  exact,
  packetFor,
  readStatus,
  registered,
  registeredLabels,
  sha,
  target,
  updates,
  verifyAndroidKit,
  verifyRow
} from '../../../vx/tools/native-kit/testing/android-probe.mjs'
import { liveSequence, mobileStep } from './exact3/android-link.mjs'
import { finishAndroid, readAppTree } from './exact3/android-observe.mjs'
import { matchAndroidLibraries } from './exact3/android-overlay.mjs'
import { androidClient, listenExact3 } from './pairing.mjs'

test('Android uses the same app library selector as Kotlin and refuses drift', () => {
  const upstream = [
    'host_app_code=0',
    'if [ "$has_app_code" = 1 ] || [ "$dev_host" = 1 ]; then',
    '    host_app_code=1',
    '    rustflags="--cfg exact_app_library $rustflags"',
    'fi'
  ]
  const script = upstream.join('\n')
  const matched = matchAndroidLibraries(script)
  const expected = upstream.slice()
  expected[1] = 'if [ "$has_app_code" = 1 ]; then'
  assert.equal(matched, expected.join('\n'))
  assert.throws(
    () => matchAndroidLibraries(matched),
    /Unexpected preview source/
  )
  assert.throws(
    () => matchAndroidLibraries(script + script),
    /Unexpected preview source/
  )
})

const initial = {
  version: 3,
  pid: 234,
  session: randomUUID(),
  project: 'notes',
  generation: 0,
  digest: '',
  state: 'ready'
}
test('only the selected registered project can join a mobile session at launch', () => {
  const response = status => 'VxPreview=' + JSON.stringify(status)
  const ack = { ...initial, state: 'registered' }
  assert.throws(() => readStatus(response(ack)))
  if (!registered) {
    assert.throws(() => readStatus(response(ack), true))
    assert.throws(() => mobileStep('ios', 'registered'))
    return
  }
  assert.deepEqual(readStatus(response(ack), true), ack)
  assert.throws(() =>
    readStatus(
      response({
        ...ack,
        generation: 1,
        project: 'todos',
        digest: sha('late')
      }),
      true
    )
  )
  for (const target of ['ios', 'android']) {
    const { project, files } = mobileStep(target, 'registered')
    assert.equal(project, registered)
    const manifest = JSON.parse(files['app.json'])
    assert.equal(manifest.app.id, bundle)
    assert.deepEqual(Object.keys(manifest.host), [target])
    assert(files['rules/index.ts'])
  }
})
const receipt = sha('kit')
const data = edit => ({
  version: 3,
  engine: exact,
  target,
  project:
    edit === 'registered' ? registered : edit === 'notes' ? 'notes' : 'todos',
  plan: Buffer.from(
    'EXPL' + sha(edit === 'logic' ? 'contract' : edit)
  ).toString('base64'),
  ibc: Buffer.from('IBC0' + sha(edit === 'contract' ? 'todos' : edit)).toString(
    'base64'
  )
})
test('Android lab pins a receipt and the bytes of exactly one emulator kit', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-go-kit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const apk = join(dir, 'native-go.apk')
  const record = JSON.stringify({
    format: 1,
    bundle,
    engine: exact,
    target,
    commit: '1'.repeat(40),
    runId: '123',
    attempt: '1',
    sha256: sha('app')
  })
  writeFileSync(join(dir, 'build.json'), record)
  writeFileSync(apk, 'app')
  assert.equal(verifyAndroidKit(dir, sha(record)).runId, '123')
  assert.throws(() => verifyAndroidKit(dir, sha('other')))
  writeFileSync(apk, 'changed')
  assert.throws(() => verifyAndroidKit(dir, sha(record)))
})
test('Android control rejects mixed devices, clients, invalid packages and ambiguous activities', async () => {
  await assert.rejects(
    listenExact3({
      project: 'todos',
      client: { ...androidClient, target: 'unknown' }
    })
  )
  const marker = 'VxPreview=' + JSON.stringify(initial)
  assert.deepEqual(readStatus('ACTIVITY\n ' + marker + '\n'), initial)
  assert.throws(() => readStatus(marker + '\n' + marker))
  for (const patch of [
    { version: 2 },
    { engine: 'old' },
    { project: 'notes' },
    { target: 'macos' },
    { ibc: 'a' },
    { plan: 'b' },
    { extra: 1 }
  ]) {
    assert.throws(() => packetFor({ ...data('todos'), ...patch }, initial))
  }
  const row = {
    status: initial,
    labels: [['Vezham Notes', '0 notes']],
    screens: [sha('first')],
    rejected: []
  }
  for (const patch of [
    { session: randomUUID() },
    { pid: 222 },
    { generation: 1 },
    { state: 'loading' }
  ])
    assert.throws(() =>
      verifyRow({ ...row, status: { ...initial, ...patch } }, 0, initial, '')
    )
  assert.throws(() => verifyRow({ ...row, labels: [['1 note']] }, 0, null, ''))
})
test('Android pairs each revision and refuses stale or incomplete evidence', async () => {
  const live = liveSequence(receipt, data)
  let status = initial
  for (let i = 0; i <= updates.length; i++) {
    const notes = status.project === 'notes'
    const labels = [
      status.project === registered
        ? registeredLabels
        : notes
          ? ['Vezham Notes', '0 notes']
          : [i === 2 || i === 3 ? 'Review tasks' : 'My tasks', '0 items left']
    ]
    if (i > 0 && i < 5)
      labels.push(
        notes
          ? ['Note One', '1 note']
          : [i === 3 ? 'Team Desk' : 'Desk', '1 item left']
      )
    const row = {
      status,
      labels,
      screens: labels.map(x => sha(x.join())),
      rejected:
        i === 1
          ? [
              'protocol',
              'engine',
              'target',
              'project',
              'session',
              'generation',
              'checksum',
              'replay'
            ]
          : []
    }
    await assert.rejects(live({ receipt: sha('other'), row }))
    if (i === 1)
      await assert.rejects(live({ receipt, row: { ...row, rejected: [] } }))
    const final = i === updates.length
    if (final) {
      await assert.rejects(live({ receipt, row }), /shutdown/)
      for (const shutdown of [false, 1, 'true'])
        await assert.rejects(live({ receipt, row, shutdown }), /shutdown/)
    } else {
      await assert.rejects(live({ receipt, row, shutdown: true }), /shutdown/)
    }
    const input = final ? { receipt, row, shutdown: true } : { receipt, row }
    const result = await live(input)
    assert.equal(result.complete, final)
    await assert.rejects(live(input))
    if (result.complete) {
      assert.equal(result.report.shutdown, true)
      assert.equal(result.report.rows.length, updates.length + 1)
      return
    }
    const { packet, digest } = packetFor(result.data, status)
    assert.equal(digest, result.digest)
    status = { ...status, generation: i + 1, project: packet.project, digest }
  }
})

test('Android retries only absent app nodes and hashes the successful capture', async () => {
  const xml = '<node package="' + bundle + '" text="Desk"/>'
  const captures = ['', '<node package="keyboard"/>', xml]
  const delays = []
  let checks = 0
  const result = await readAppTree(
    () => checks++,
    () => captures.shift(),
    appNodes,
    delay => delays.push(delay)
  )
  assert.deepEqual(delays, [250, 500])
  assert.equal(checks, 4)
  assert.deepEqual(result, {
    nodes: [{ package: bundle, text: 'Desk' }],
    hash: sha(xml)
  })
  assert.equal(captures.length, 0)
})

test('Android refuses a missing tree, lost foreground or a failed dump', async () => {
  let reads = 0
  const missing = () => {
    reads++
    return ''
  }
  const noop = () => undefined
  await assert.rejects(
    readAppTree(noop, missing, appNodes, noop),
    /after four reads/
  )
  assert.equal(reads, 4)
  const changed = () => {
    throw new Error('foreground changed')
  }
  await assert.rejects(
    readAppTree(changed, missing, appNodes, noop),
    /foreground changed/
  )
  assert.equal(reads, 4)
  await assert.rejects(
    readAppTree(
      noop,
      () => {
        throw new Error('adb failed')
      },
      appNodes,
      noop
    ),
    /adb failed/
  )
  let checks = 0
  await assert.rejects(
    readAppTree(
      () => {
        if (++checks === 2) changed()
      },
      () => '<node package="' + bundle + '"/>',
      appNodes,
      noop
    ),
    /foreground changed/
  )
})

test('Android waits for the dedicated serial to leave ADB before the last advance', async () => {
  const serial = 'emulator-5584'
  const row = { status: { generation: updates.length } }
  const header = 'List of devices attached\n'
  const listings = [
    header + serial + '\tdevice',
    header + serial + '\toffline',
    header + 'emulator-5586\tdevice'
  ]
  const events = []
  await finishAndroid({
    row,
    receipt,
    serial,
    alive: () => false,
    devices: () => listings.shift(),
    pause: ms => events.push(ms),
    control: (url, body) => {
      events.push([url, body])
      return { complete: true }
    }
  })
  assert.equal(listings.length, 0)
  assert.deepEqual(events, [
    500,
    500,
    ['/advance', { receipt, row, shutdown: true }]
  ])
})

test('No Android completion for a live AVD, unreadable listing or retained serial', async () => {
  let requests = 0
  const delays = []
  const options = {
    row: { status: { generation: updates.length } },
    receipt,
    serial: 'emulator-5584',
    alive: () => false,
    devices: () => 'List of devices attached',
    pause: ms => delays.push(ms),
    control: () => {
      requests++
      return { complete: true }
    }
  }
  await assert.rejects(
    finishAndroid({ ...options, alive: () => true }),
    /dedicated emulator/
  )
  await assert.rejects(
    finishAndroid({ ...options, devices: () => '' }),
    /ADB listing/
  )
  await assert.rejects(
    finishAndroid({
      ...options,
      devices: () => 'List of devices attached\nemulator-5584\toffline'
    }),
    /still listed/
  )
  await assert.rejects(
    finishAndroid({ ...options, row: { status: { generation: 5 } } })
  )
  assert.equal(requests, 0)
  assert.deepEqual(delays, Array(19).fill(500))
})
