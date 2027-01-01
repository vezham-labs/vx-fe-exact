import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import {
  bundle,
  interactions,
  registered,
  updates
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  artifactDigest,
  digest
} from '../../../../vx/tools/native-kit/testing/ios-artifact.mjs'
import {
  checkDuoImage,
  checkProfile,
  duoDisplay,
  exerciseIos,
  iosTarget,
  observation,
  requestFor,
  verifyDuoWidth,
  verifyIosKit
} from '../../../../vx/tools/native-kit/testing/ios-probe.mjs'
import {
  checkCapacity,
  checkProcessCapacity,
  labEndpoint
} from '../../../../vx/tools/native-kit/testing/jobs.mjs'
import { connection } from '../lab/link.mjs'
import { recoverControl } from './mobile-recovery.mjs'

const { env } = process
const family = env.VX_LAB_FAMILY
const pin = env.EXACT_SIM
assert.equal(process.platform, 'darwin')
assert.equal(process.arch, 'arm64')
assert.match(pin, /^[0-9A-F]{8}-(?:[0-9A-F]{4}-){3}[0-9A-F]{12}$/i)
const dir = resolve(env.VX_KIT_DIR)
const receipt = env.VX_IOS_RECEIPT_SHA256
const local = env.VX_PRIVATE_IOS_COMMIT
  ? { commit: env.VX_PRIVATE_IOS_COMMIT, inputs: env.VX_PRIVATE_IOS_INPUT }
  : undefined
const cloud =
  env.VX_XCODE_BUILD_ID || env.VX_REVIEWED_COMMIT
    ? { commit: env.VX_REVIEWED_COMMIT, build: env.VX_XCODE_BUILD_ID }
    : undefined
const kit = verifyIosKit(dir, receipt, local, cloud)
const measureDuo = Boolean(
  (local || cloud) && family === 'duo' && env.VX_LAB_FOLDS === '1'
)
if (local) assert(family === 'duo' && env.VX_LAB_FOLDS === '1')
const { address, port } = labEndpoint(env.VX_LAB_ADDRESS, env.VX_LAB_PORT)
const control = interactions
  ? undefined
  : recoverControl(connection(env.VX_LAB_TLS, address, port).control)
const root = mkdtempSync(join(tmpdir(), 'vx-ios-check-'))
const options = {
  encoding: 'utf8',
  timeout: 45000,
  maxBuffer: 16 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'pipe']
}
// vx-bot/NOTE: The lab capacity check only needs the process table and three system limits.
const run = (cmd, ...args) => {
  switch (cmd) {
    case '/usr/bin/xcrun':
      return execFileSync('/usr/bin/xcrun', args, options).trim()
    case '/usr/bin/plutil':
      return execFileSync('/usr/bin/plutil', args, options).trim()
    case '/usr/bin/unzip':
      return execFileSync('/usr/bin/unzip', args, options).trim()
    case '/bin/ps':
      return execFileSync('/bin/ps', args, options).trim()
    case '/usr/sbin/sysctl':
      return execFileSync('/usr/sbin/sysctl', args, options).trim()
    case '/bin/zsh':
      assert.deepEqual(args, ['-fc', 'ulimit -u'])
      return execFileSync('/bin/zsh', ['-fc', 'ulimit -u'], options).trim()
    case '/usr/bin/memory_pressure':
      return execFileSync('/usr/bin/memory_pressure', ['-Q'], options).trim()
    default:
      throw new Error('Unknown simulator tool')
  }
}
const sim = (...args) => run('/usr/bin/xcrun', 'simctl', ...args)
const observer = 'app.vezham.lab.nativegoobserve.xctrunner'
const observerBinary = 'PlugIns/Observe.xctest/Observe'
const devices = () =>
  Object.entries(
    JSON.parse(sim('list', 'devices', 'available', '--json')).devices
  ).flatMap(([runtime, items]) => items.map(x => ({ ...x, runtime })))

const checkFiles = (folder, expected) => {
  assert.equal(artifactDigest(folder), expected)
}
const validateContents = (kind, name) => {
  const archive = join(dir, kind + '.zip')
  assert.equal(digest(archive), kit[kind].sha256)
  const entries = run('/usr/bin/unzip', '-Z1', archive).split('\n')
  assert(entries.length > 1 && new Set(entries).size === entries.length)
  for (const file of entries)
    assert(
      file.startsWith(name + '/') &&
        !file.split('/').includes('..') &&
        !file.includes('\\')
    )
}

const openKit = () => {
  validateContents('simulator', 'Hello.app')
  validateContents('observer', 'Products')
  const app = join(root, 'Hello.app')
  const products = join(root, 'Products')
  const extract = { ...options, cwd: dir }
  execFileSync('/usr/bin/ditto', ['-x', '-k', './simulator.zip', root], extract)
  execFileSync('/usr/bin/ditto', ['-x', '-k', './observer.zip', root], extract)
  checkFiles(app, kit.simulator.files)
  checkFiles(products, kit.observer.files)
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', './Hello.app'], {
    ...options,
    cwd: root
  })
  return { app, products }
}
const verifyBundle = (path, id, executable, sha) => {
  assert.equal(
    run(
      '/usr/bin/plutil',
      '-extract',
      'CFBundleIdentifier',
      'raw',
      '-o',
      '-',
      join(path, 'Info.plist')
    ),
    id
  )
  assert.equal(digest(join(path, executable)), sha)
}
const { app, products } = openKit()
const runner = join(products, 'Release-iphonesimulator/Observe-Runner.app')
const specFiles = readdirSync(products).filter(x =>
  /^Observe_iphonesimulator[\d.]+-arm64\.xctestrun$/.test(x)
)
assert.equal(specFiles.length, 1)
const spec = join(products, specFiles[0])
verifyBundle(app, bundle, 'Hello', kit.executable)
verifyBundle(runner, observer, observerBinary, kit.plugin)

assert.equal(
  run('/usr/bin/xcrun', 'lipo', '-archs', join(app, 'Hello')),
  'arm64'
)
assert.match(
  run('/usr/bin/xcrun', 'vtool', '-show-build', join(app, 'Hello')),
  /^\s*platform\s+IOSSIMULATOR\s*$/m
)
if (local || cloud) {
  for (const file of [join(app, 'Hello'), join(runner, observerBinary)]) {
    const info = run('/usr/bin/xcrun', 'vtool', '-show-build', file)
    assert.equal(info.match(/^\s*sdk\s+([\d.]+)\s*$/m)?.[1], kit.sdk)
  }
}
assert.deepEqual(readdirSync(root).sort(), ['Hello.app', 'Products'])
const list = devices()
const chosen = list.find(x => x.udid === pin)
assert(chosen?.isAvailable)
const profile = {
  family,
  name: chosen.name,
  type: chosen.deviceTypeIdentifier,
  runtime: chosen.runtime
}
checkProfile(family, profile)
checkCapacity(list, pin, false, () => run('/usr/bin/memory_pressure', '-Q'))
checkProcessCapacity(family, run, process.getuid())
assert(
  !run('/bin/ps', '-axo', 'comm=').includes('qemu-system-'),
  'Wait for the emulator'
)
const free = Number(
  run('/usr/bin/memory_pressure', '-Q').match(/free percentage:\s*(\d+)%/)?.[1]
)
assert(free >= 30, 'Wait for more memory')
console.log(
  'Verified kit',
  kit.commit,
  chosen.name,
  chosen.runtime,
  'free',
  free,
  'work',
  root
)

const container = (id, kind = 'app') =>
  realpathSync(sim('get_app_container', pin, id, kind))
const installed = id => {
  const text = sim('listapps', pin)
  const xml = execFileSync(
    '/usr/bin/plutil',
    ['-convert', 'xml1', '-o', '-', '-'],
    { ...options, stdio: ['pipe', 'pipe', 'pipe'], input: text }
  )
  assert(xml.includes('<plist'))
  return xml.includes('<key>' + id + '</key>')
}
const checkObserver = () => {
  if (installed(observer))
    verifyBundle(container(observer), observer, observerBinary, kit.plugin)
}
const checkInstalled = () => {
  const path = container(bundle)
  verifyBundle(path, bundle, 'Hello', kit.executable)
  checkFiles(path, kit.simulator.files)
  return path
}

let booted = false
try {
  sim('boot', pin)
  booted = true
  execFileSync('/usr/bin/xcrun', ['simctl', 'bootstatus', pin], {
    ...options,
    timeout: 160000
  })
  checkObserver()
  if (!installed(bundle)) sim('install', pin, app)
  const binary = join(checkInstalled(), 'Hello')
  const folder = join(container(bundle, 'data'), 'tmp')
  const input = join(folder, 'vx-request.json'),
    output = join(folder, 'vx-response.json')
  assert(!existsSync(input), 'An earlier preview request is pending')
  const old = existsSync(output) ? readFileSync(output, 'utf8') : ''
  const key = randomBytes(32)
  const result = execFileSync(
    '/usr/bin/xcrun',
    ['simctl', 'launch', pin, bundle],
    {
      ...options,
      timeout: 120000,
      env: {
        ...env,
        SIMCTL_CHILD_VX_GO_DUO_LAYOUT: measureDuo ? '1' : '0',
        SIMCTL_CHILD_VX_GO_PROJECTS: ['todos', 'notes', registered]
          .filter(Boolean)
          .join(','),
        SIMCTL_CHILD_VX_GO_LAUNCH_KEY: key.toString('base64')
      }
    }
  ).trim()
  const pid = Number(result.split(': ').at(-1))
  assert(
    result.startsWith(bundle + ': ') && Number.isSafeInteger(pid) && pid > 0
  )
  const assertOwned = () => {
    assert.equal(
      realpathSync(run('/bin/ps', '-ww', '-p', String(pid), '-o', 'comm=')),
      binary
    )
    assert.equal(digest(binary), kit.executable)
  }
  const read = async nonce => {
    for (let i = 0; i < 150; i++) {
      if (existsSync(output)) {
        const stats = lstatSync(output)
        assert(stats.isFile() && stats.size <= 4096)
        const text = readFileSync(output, 'utf8')
        const item = JSON.parse(text)
        if (item.nonce === nonce && text !== old) {
          assert.equal(item.status.pid, pid)
          return item.status
        }
      }
      await wait(120)
    }
    throw new Error('No matching simulator reply')
  }
  const send = async (body, digest, wrongKey) => {
    assertOwned()
    const request = requestFor(wrongKey ? randomBytes(32) : key, body, digest)
    assert(!existsSync(input))
    const staging = join(folder, 'vx-' + request.nonce)
    writeFileSync(staging, JSON.stringify(request), { flag: 'wx', mode: 0o600 })
    renameSync(staging, input)
    return read(request.nonce)
  }
  let step = 0
  const observe = method => {
    assertOwned()
    assert.deepEqual(
      devices()
        .filter(x => x.state !== 'Shutdown')
        .map(x => x.udid),
      [pin]
    )
    checkFiles(products, kit.observer.files)
    checkObserver()
    const args = [
      'test-without-building',
      '-xctestrun',
      spec,
      '-destination',
      'id=' + pin,
      '-parallel-testing-enabled',
      'NO',
      '-only-testing:Observe/Observe/' + method,
      '-derivedDataPath',
      join(root, 'work'),
      '-resultBundlePath',
      join(root, String(step++) + '.xcresult')
    ]
    const stdout = execFileSync('/usr/bin/xcodebuild', args, {
      ...options,
      timeout: 120000
    })
    assertOwned()
    const sample = observation(stdout, method)
    if (measureDuo && method === 'testPreserved') {
      const geometry = JSON.parse(
        readFileSync(join(folder, 'vx-layout.json'), 'utf8')
      )
      assert.equal(geometry.pid, pid)
      console.log('UIKit and Exact', JSON.stringify(geometry))
      sample.geometry = geometry
      if (step >= 4 && step <= 7) {
        const path = join(root, 'pose-' + (step - 4) + '.png')
        sample.display = duoDisplay(sample)
        sim('io', pin, 'screenshot', '--display=' + sample.display, path)
        const png = readFileSync(path)
        checkDuoImage(sample, png)
        sample.capture = digest(path)
      }
    }
    return sample
  }
  let hinge
  if (env.VX_LAB_FOLDS === '1') {
    assert.equal(family, 'duo')
    const { hinge: makeFold } =
      await import('../../../../vx/tools/native-kit/testing/duo/duo.mjs')
    const cli = (tool, ...args) => {
      assert(['xcrun', 'codesign'].includes(tool))
      return execFileSync('/usr/bin/' + tool, args, options).trim()
    }
    const fold = makeFold({ cli, sim, hash: digest, scratch: root, udid: pin })
    hinge = {
      fold: async angle => {
        const value = fold(angle)
        await wait(1200)
        return value
      },
      readAngle: () => {
        const reading = sim('spawn', pin, join(root, 'hinge_helper'), 'angle')
        assert(reading)
        return Number(reading)
      }
    }
  }
  const initial = await read('')
  if (interactions) {
    const { runInteractions } = await import('./registered-check.mjs')
    const { exercise } = await import(
      `../../../../apps/${registered}-native/lab/ios.mjs`
    )
    await runInteractions({
      platform: iosTarget,
      initial,
      device: profile,
      kit: receipt,
      root,
      apply: ({ payload, digest }) =>
        send(Buffer.from(payload, 'base64'), digest),
      exercise: status =>
        exercise({
          root,
          profile,
          pin,
          folder,
          hinge,
          sim,
          assertOwned,
          status
        })
    })
    assertOwned()
  } else {
    await exerciseIos({
      device: { ...profile, pid, executable: kit.executable },
      receipt,
      initial,
      control: async (path, input) => {
        if (measureDuo && input.row.status.generation === 1)
          verifyDuoWidth(input.row.folds)
        return control(path, input)
      },
      send,
      observe,
      assertOwned,
      hinge
    })
    console.log('PASS', updates.length, 'updates in one simulator process')
  }
  checkInstalled()
} finally {
  if (booted) {
    sim('shutdown', pin)
    assert.equal(devices().find(x => x.udid === pin)?.state, 'Shutdown')
    console.log('Closed dedicated', chosen.name)
  }
}
