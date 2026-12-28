import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  unlinkSync
} from 'node:fs'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { selectAppleDevice } from '../../../apps-internals/native-go/tools/lab/apple.mjs'
import { verifyKit } from '../release/exact3-kit.mjs'
import { digest, hash, manifest } from '../release/exact3-payload.mjs'
import { stageConnected, stageNotes } from './exact3-stage.mjs'

const run = (program, args, child = {}) =>
  execFileSync(program, args, {
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !key.startsWith('SIMCTL_CHILD_')
        )
      ),
      ...child
    },
    encoding: 'utf8',
    timeout: 60000,
    maxBuffer: 8 * 1024 * 1024
  }).trim()

export const selectSimulator = (devices, family, pin) => {
  assert.match(
    pin ?? '',
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,
    'Set EXACT_SIM to the dedicated device UDID'
  )
  const list = Object.entries(devices).flatMap(([r, items]) =>
    items.map(x => ({ ...x, r }))
  )
  const device = selectAppleDevice(family, list, { shared: true, pin })
  assert.equal(device.udid, pin, 'Wrong dedicated device')
  assert.equal(device.state, 'Booted', 'Boot the dedicated simulator first')
  const type = device.deviceTypeIdentifier
  if (family === 'iphone')
    assert.equal(type, 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro')
  if (family === 'ipad')
    assert.match(
      type,
      /^com\.apple\.CoreSimulator\.SimDeviceType\.iPad-Pro-11-inch-.*M5/
    )
  return { family, model: device.name, runtime: device.r, deviceType: type }
}

const validSize = rect =>
  Array.isArray(rect) &&
  rect.length === 4 &&
  rect.every(Number.isFinite) &&
  rect[2] > 0 &&
  rect[3] > 0

// vx-bot/NOTE: Exact observes a display link after the first commit. The label may arrive on a later frame.
export const frameEvidence = (tree, expected, forbidden, started, now) => {
  const {
    sessions,
    processStartUnix,
    presentTargetUnix,
    launchProxyMs,
    mainStallMs,
    pendingFrames
  } = tree
  assert.equal(sessions.length, 1)
  const [{ refusal, revision, viewport, nodes }] = sessions
  assert.equal(refusal, '')
  assert(Number.isSafeInteger(revision) && revision > 0)
  assert(validSize(viewport) && validSize(tree.contentArea))
  assert(
    [processStartUnix, presentTargetUnix, launchProxyMs, mainStallMs].every(
      Number.isFinite
    )
  )
  assert(
    processStartUnix >= started / 1000 - 0.1 &&
      presentTargetUnix <= now / 1000 + 0.1,
    'Stale simulator frame'
  )
  assert(
    launchProxyMs > 0 &&
      Math.abs((presentTargetUnix - processStartUnix) * 1000 - launchProxyMs) <
        0.1
  )
  assert(
    Number.isSafeInteger(pendingFrames) &&
      pendingFrames >= 0 &&
      mainStallMs >= 0
  )
  for (const text of expected)
    assert(
      nodes.some(node => node.text === text && validSize(node.frame)),
      'Missing expected UIKit label'
    )
  for (const text of forbidden)
    assert(
      !nodes.some(node => node.text === text),
      'Unexpected notebook content'
    )
  return { revision, viewport, launchProxyMs, pendingFrames, mainStallMs }
}

const processIds = (exec, executable) =>
  exec('/bin/ps', ['-axww', '-o', 'pid=,comm='])
    .split('\n')
    .flatMap(line => {
      const row = line.match(/^\s*(\d+)\s+(.+)$/)
      if (!row || basename(row[2]) !== basename(executable)) return []
      return realpathSync(row[2]) === executable ? [Number(row[1])] : []
    })

const readFrame = async (path, check) => {
  const end = performance.now() + 30000
  while (performance.now() < end) {
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (info) {
      assert(
        info.isFile() &&
          info.nlink === 1 &&
          info.size > 0 &&
          info.size < 4 * 1024 * 1024
      )
      const bytes = readFileSync(path)
      const tree = JSON.parse(bytes)
      return { ...check(tree), treeSHA256: hash(bytes) }
    }
    await delay(100)
  }
  throw new Error('No Exact simulator frame for the requested label')
}

export const simulatorKit = (tmp, product, options, exec = run) => {
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_LAB_FAMILY: family,
    EXACT_SIM: pin
  } = options
  const kit = verifyKit(dir, name, receipt)
  assert.equal(kit.target, 'ios')
  assert.equal(kit.product, product)
  const staged = join(tmp, 'staged')
  const stage = product === 'notes' ? stageNotes : stageConnected
  stage(staged, 'ios')
  const sources = rows =>
    rows.map(({ file, size, sha256 }) => ({ file, size, sha256 }))
  assert.deepEqual(
    sources(manifest(staged)),
    sources(kit.inputs),
    'Stale simulator sources'
  )
  const sim = (...args) => exec('xcrun', ['simctl', ...args])
  const selected = () =>
    selectSimulator(
      JSON.parse(sim('list', 'devices', 'available', '--json')).devices,
      family,
      pin
    )
  const device = selected()
  const archive = join(tmp, 'verified.zip')
  copyFileSync(join(dir, kit.file), archive, constants.COPYFILE_EXCL)
  assert.equal(digest(archive), kit.sha256)
  const extracted = join(tmp, 'unpacked')
  mkdirSync(extracted)
  exec('/usr/bin/ditto', ['-x', '-k', archive, extracted])
  const names = readdirSync(extracted)
  assert.equal(names.length, 1)
  assert(names[0].endsWith('.app'))
  const expected = join(extracted, names[0])
  const container = kind =>
    realpathSync(sim('get_app_container', pin, kit.bundle, kind))
  const app = container('app')
  const home = container('data')
  const files = manifest(expected)
  const fingerprint = hash(JSON.stringify(files))
  const verify = () => {
    assert.deepEqual(selected(), device)
    assert.equal(container('app'), app)
    assert.equal(container('data'), home)
    assert.equal(
      hash(JSON.stringify(manifest(app))),
      fingerprint,
      'Installed app differs from verified kit'
    )
    exec('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  }
  verify()
  const property = key =>
    exec('/usr/bin/plutil', [
      '-extract',
      key,
      'raw',
      '-o',
      '-',
      join(app, 'Info.plist')
    ])
  assert.equal(property('CFBundleIdentifier'), kit.bundle)
  const file = property('CFBundleExecutable')
  assert(files.some(item => item.file === file && basename(file) === file))
  const binary = join(app, file)
  assert.equal(exec('xcrun', ['lipo', '-archs', binary]), 'arm64')
  assert.match(
    exec('xcrun', ['vtool', '-show-build', binary]),
    /^\s*platform\s+IOSSIMULATOR\s*$/m
  )
  const pids = () => processIds(exec, binary)
  const documents = join(home, 'Documents')
  assert.equal(realpathSync(documents), documents)
  const launches = []
  const idle = () =>
    assert.deepEqual(pids(), [], 'A simulator session already owns this app')
  const visit = async ({
    label,
    prepare,
    expected,
    forbidden = [],
    interact
  }) => {
    verify()
    idle()
    const work = mkdtempSync(join(documents, 'vx-lab-'))
    const filename = 'vx-frame-' + randomUUID() + '.json'
    const path = join(documents, filename)
    const child = prepare(work)
    assert(!lstatSync(path, { throwIfNoEntry: false }))
    const start = Date.now()
    const line = exec(
      'xcrun',
      [
        'simctl',
        'launch',
        pin,
        kit.bundle,
        '--tree',
        filename,
        '--main-stall-probe',
        expected[0]
      ],
      child
    )
    const pid = Number(line.match(/:\s*(\d+)$/)?.[1])
    assert(
      line.startsWith(kit.bundle + ':') && Number.isSafeInteger(pid) && pid > 1,
      'Missing simulator PID'
    )
    const owns = () => {
      assert.deepEqual(pids(), [pid], 'Unexpected simulator process')
      // vx-bot/NOTE: A concurrent launch can return the right app and PID. Only this invocation knows the tree filename.
      const args = exec('/bin/ps', [
        '-ww',
        '-p',
        String(pid),
        '-o',
        'command='
      ]).split(/\s+/)
      const flag = args.indexOf('--tree')
      assert(
        flag > 0 && args[flag + 1] === filename,
        'Simulator launch belongs to another session'
      )
    }
    owns()
    try {
      assert(!launches.some(item => item.pid === pid), 'Reused simulator PID')
      const frame = await readFrame(path, tree =>
        frameEvidence(tree, expected, forbidden, start, Date.now())
      )
      owns()
      if (interact) await interact(work, owns)
      owns()
      launches.push({ label, pid, ...frame })
    } finally {
      // vx-bot/NOTE: Never terminate an app that another session relaunched.
      owns()
      exec('/bin/kill', ['-TERM', String(pid)])
      for (let n = 0; n < 50 && pids().includes(pid); n++) await delay(100)
      idle()
    }
    unlinkSync(path)
    return work
  }
  const evidence = () => {
    verify()
    idle()
    assert.deepEqual(verifyKit(dir, name, receipt), kit)
    return {
      kit: name,
      receipt,
      packageSHA256: kit.sha256,
      bundle: kit.bundle,
      fingerprint,
      device,
      launches
    }
  }
  return { visit, evidence }
}
