import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import {
  bundle,
  exact,
  packetFor,
  registered,
  sha,
  updates,
  verifyRow
} from './android-probe.mjs'

export const iosTarget = 'aarch64-apple-ios-sim'
const fingerprint = /^[a-f0-9]{64}$/
const methods = [
  'testEmptyNotes',
  'testFirstTodo',
  'testContract',
  'testReducer',
  'testAddNote',
  'testEmptyTodos',
  ...(registered
    ? [registered === 'reminders' ? 'testEmptyReminders' : 'testRegistered']
    : []),
  'testEmptyNotes'
]
const prefix = 'com.apple.CoreSimulator.'
const profiles = {
  iphone: ['iPhone 17 Pro', 'iPhone-17-Pro', '26-3'],
  ipad: ['iPad Pro 11-inch (M5)', 'iPad-Pro-11-inch-M5-12GB', '26-3'],
  duo: ['Vezham Native Go Duo', 'iPhone-Duo', '27-3']
}

export const checkProfile = (family, device) => {
  assert(Object.hasOwn(profiles, family))
  const [name, type, runtime] = profiles[family]
  assert.equal(device.name, name)
  assert.equal(device.runtime, prefix + 'SimRuntime.iOS-' + runtime)
  const id = device.type
  assert.equal(id, prefix + 'SimDeviceType.' + type)
}

export const verifyIosKit = (dir, receipt, local, cloud) => {
  assert(!(local && cloud))
  assert.match(receipt, fingerprint)
  assert.deepEqual(readdirSync(dir).sort(), [
    'build.json',
    'observer.zip',
    'simulator.zip'
  ])
  const read = name => {
    const path = join(dir, name)
    assert(lstatSync(path).isFile())
    return readFileSync(path)
  }
  const bytes = read('build.json')
  assert.equal(sha(bytes), receipt)
  const data = JSON.parse(bytes)
  const {
    simulator,
    observer,
    executable,
    plugin,
    commit,
    runId,
    attempt,
    ...meta
  } = data
  if (local || cloud) {
    assert.equal(commit, (local ?? cloud).commit)
    if (local) {
      assert.equal(meta.inputs, local.inputs)
      assert.match(meta.inputs, fingerprint)
    } else {
      assert.equal(meta.build, cloud.build)
      for (const id of [meta.build, meta.workflow, meta.product])
        assert.match(id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
    }
    assert.match(meta.sdk, /^27\.\d+(?:\.\d+)?$/)
    assert.match(meta.xcode, /^27[A-Z][a-zA-Z0-9]+$/)
    assert(!('runId' in data || 'attempt' in data))
  } else {
    for (const id of [runId, attempt]) assert.match(id, /^[1-9]\d*$/)
  }
  assert.deepEqual(meta, {
    ...(cloud
      ? {
          provider: 'xcode-cloud',
          build: cloud.build,
          product: meta.product,
          workflow: meta.workflow,
          scheme: 'ExactMacSecond',
          sdk: meta.sdk,
          xcode: meta.xcode
        }
      : {}),
    ...(local
      ? {
          provider: 'private-mini',
          inputs: local.inputs,
          sdk: meta.sdk,
          xcode: meta.xcode
        }
      : {}),
    format: 1,
    bundle,
    engine: exact,
    target: iosTarget
  })
  for (const [key, info] of [
    ['simulator', simulator],
    ['observer', observer]
  ]) {
    assert.deepEqual(Object.keys(info).sort(), ['files', 'sha256'])
    assert.match(info.files, fingerprint)
    assert.equal(info.sha256, sha(read(key + '.zip')))
  }
  for (const digest of [plugin, executable]) assert.match(digest, fingerprint)
  assert.match(commit, /^[0-9a-f]{40}$/)
  return data
}

export const observation = (stdout, method) => {
  assert([...methods, 'testPreserved'].includes(method))
  const lines = stdout.split(/\r?\n/)
  assert(lines.includes('** TEST EXECUTE SUCCEEDED **'))
  assert.equal(
    lines.filter(
      line =>
        line.startsWith('Test Case ') &&
        line.includes(method) &&
        line.includes(' passed ')
    ).length,
    1
  )
  const payload = lines.filter(line => line.startsWith('VX_GO_UI '))
  assert.equal(payload.length, 1)
  const { labels, screens, width, height, composer } = JSON.parse(
    payload[0].slice(9)
  )
  for (const n of [width, height])
    assert(Number.isInteger(n) && n > 0 && n <= 4096)
  if (composer !== undefined) {
    assert.equal(method, 'testPreserved')
    for (const k of ['left', 'right']) assert(Number.isInteger(composer[k]))
  }
  return {
    labels,
    screens,
    width,
    height,
    ...(composer === undefined ? {} : { composer })
  }
}

// vx-bot/NOTE: Xcode 27.3 lists both Duo panels even when only one is
// visible. Match the measured XCTest window to the panel, then verify
// the PNG pixels. simctl may encode the inner panel in portrait order.
export const duoDisplay = ({ width, height }) => {
  if (width === 466 && height === 678) return '1'
  if (width === 951 && height === 669) return '3'
  throw new Error('Unknown iOS 27.3 Duo display size')
}

export const checkDuoImage = (sample, png) => {
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(png.toString('ascii', 12, 16), 'IHDR')
  const pixels = [png.readUInt32BE(16), png.readUInt32BE(20)]
  const expected = [sample.width * 3, sample.height * 3]
  const bySize = (a, b) => a - b
  assert.deepEqual(pixels.sort(bySize), expected.sort(bySize))
}

const angles = [0, 130, 180, 0]
export const verifyTransitions = poses => {
  assert.deepEqual(
    poses.map(p => p.requested),
    angles
  )
  for (const p of poses) {
    assert.equal(p.measured, p.requested)
    assert.deepEqual(p.labels, [['Desk', '1 item left']])
    assert.equal(p.screens.length, 1)
    assert.match(p.screens[0], fingerprint)
    for (const n of [p.width, p.height])
      assert(Number.isInteger(n) && n > 0 && n <= 4096)
  }
  assert.equal(poses[0].width, poses.at(-1).width)
  assert.equal(poses[0].height, poses.at(-1).height)
}

// vx-bot/NOTE: On the dedicated iOS 27.3 Duo, independently measure
// the XCTest app window and the visible composer row inside it. The previous
// compatibility host could preserve the labels inside a shrunken window.
export const verifyDuoWidth = poses => {
  verifyTransitions(poses)
  for (const pose of poses) {
    const { requested, width, height, composer, geometry } = pose
    assert.match(pose.capture, fingerprint)
    assert.equal(pose.display, duoDisplay(pose))
    const expected = requested === 0 ? 466 : 951
    assert(
      Math.abs(width - expected) <= 2,
      'Duo did not fill the active display'
    )
    assert(height > 500, 'Duo window is too short')
    const { left, right } = composer
    const { safeLeft, safeRight, contentLeft, contentRight, viewport } =
      geometry
    assert.equal(geometry.width, width)
    assert.equal(geometry.height, height)
    assert.equal(geometry.generation, 1)
    for (const edge of [
      safeLeft,
      safeRight,
      contentLeft,
      contentRight,
      left,
      right,
      viewport
    ])
      assert(Number.isInteger(edge) && edge >= 0)
    assert(safeLeft + safeRight <= 100, 'Unexpected display insets')
    assert.equal(contentLeft, safeLeft, 'Content misses the leading safe edge')
    assert.equal(
      contentRight,
      safeRight,
      'Content misses the trailing safe edge'
    )
    assert.equal(viewport, width - safeLeft - safeRight)
    for (const gap of [left - safeLeft, right - safeRight])
      assert(
        Math.abs(gap - 20) <= 2,
        'Composer must respect the 20-point Contract padding'
      )
    assert(width - left - right >= viewport - 44, 'Composer did not reflow')
  }
  assert.deepEqual(poses[0].composer, poses.at(-1).composer)
  assert.deepEqual(poses[0].geometry, poses.at(-1).geometry)
}

export const exerciseTransitions = async ({
  fold,
  readAngle,
  observe,
  assertOwned
}) => {
  const poses = []
  try {
    for (const requested of angles) {
      await assertOwned()
      assert.equal(await fold(requested), requested)
      const sample = await observe('testPreserved')
      const measured = await readAngle()
      await assertOwned()
      assert.equal(measured, requested)
      poses.push({ requested, measured, ...sample })
      console.log(
        'Duo retained Desk at',
        measured,
        'degrees',
        sample.width,
        'x',
        sample.height,
        sample.composer ?? ''
      )
    }
    verifyTransitions(poses)
    return poses
  } finally {
    if (poses.length !== angles.length) await fold(0)
  }
}

export const verifyAppleObservation = (row, index, family, first) => {
  if (row.folds !== undefined) {
    assert.equal(index, 1)
    assert.equal(family, 'duo')
    verifyTransitions(row.folds)
    for (const pose of row.folds) {
      if (pose.geometry) assert.equal(pose.geometry.pid, row.status.pid)
      if (pose.capture) assert.match(pose.capture, fingerprint)
    }
  }
  const { device, method, width, height } = row
  assert.equal(device.family, family)
  checkProfile(family, device)
  if (first) assert.deepEqual(device, first.device)
  assert.equal(method, methods[index])
  for (const n of [width, height])
    assert(Number.isInteger(n) && n > 0 && n <= 4096)
  if (index === 1) {
    const proof = row.preserved
    assert.deepEqual(proof.labels, [['Desk', '1 item left']])
    assert.equal(proof.screens.length, 1)
    assert.match(proof.screens[0], fingerprint)
    assert.equal(row.refusedWrongKey, true)
  } else {
    assert.equal(row.preserved, undefined)
    assert.equal(row.refusedWrongKey, undefined)
  }
}

export const requestFor = (key, body, digest = sha(body)) => {
  assert.equal(key.length, 32)
  const nonce = randomUUID()
  const auth = createHmac('sha256', key)
    .update(nonce + ':' + digest + ':')
    .update(body)
    .digest('base64')
  return { nonce, digest, payload: body.toString('base64'), auth }
}

export const exerciseIos = async ({
  device,
  receipt,
  initial,
  control,
  send,
  observe,
  assertOwned,
  hinge
}) => {
  let previous,
    last,
    status = initial,
    digest = ''
  assert.equal(status.pid, device.pid)
  for (const [i, method] of methods.entries()) {
    assert.equal(status.generation, i)
    assert.equal(status.state, 'ready')
    assert.equal(status.digest, digest)
    await assertOwned()
    const sample = await observe(method)
    const row = { device, status, method, ...sample, rejected: [] }
    if (i === 1) {
      const reject = async (changes, checksum, wrongKey = false) => {
        const data = Buffer.from(JSON.stringify({ ...last.packet, ...changes }))
        const answer = await send(data, checksum, wrongKey)
        assert.deepEqual(answer, { ...status, state: 'rejected' })
      }
      const next = { generation: 2 }
      await reject(next, undefined, true)
      row.refusedWrongKey = true
      for (const [key, value] of Object.entries({
        protocol: { version: 2 },
        engine: { engine: 'old' },
        target: { target: 'aarch64-linux-android' },
        project: { project: 'inventory' },
        session: { session: randomUUID() },
        generation: { generation: 3 }
      })) {
        await reject({ ...next, ...value })
        row.rejected.push(key)
      }
      await reject(next, '0'.repeat(64))
      row.rejected.push('checksum')
      await reject({})
      row.rejected.push('replay')
      row.preserved = await observe('testPreserved')
      if (hinge) {
        assert.equal(device.family, 'duo')
        row.folds = await exerciseTransitions({
          ...hinge,
          observe,
          assertOwned
        })
      }
    }
    await assertOwned()
    verifyAppleObservation(row, i, device.family)
    verifyRow(row, i, previous, digest)
    console.log(
      'Verified',
      device.family,
      status.pid,
      i,
      row.labels.flat().join(', '),
      row.rejected.length,
      'refusals'
    )
    const answer = await control('/advance', { receipt, row })
    if (i === updates.length) {
      assert.deepEqual(answer, { complete: true })
      await assertOwned()
      return
    }
    assert.equal(answer.complete, false)
    last = packetFor(answer.data, status, iosTarget)
    assert.equal(answer.digest, last.digest)
    digest = last.digest
    previous = status
    status = await send(Buffer.from(last.payload, 'base64'), digest)
    assert.deepEqual(status, {
      ...previous,
      project: answer.data.project,
      generation: i + 1,
      digest
    })
  }
}
