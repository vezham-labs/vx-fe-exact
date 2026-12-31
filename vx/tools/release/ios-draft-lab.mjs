import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { readClosedNotebook } from '../../../apps/notes-native/exact3/mobile-session.mjs'
import { startLab } from '../../../apps/todos-native/exact3/connected/lab.mjs'
import { verifyKit } from '../native-kit/exact3-kit.mjs'
import { digest, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { simulatorKit } from '../native-kit/exact3-simulator.mjs'
import { startupSeed } from './mobile-start.mjs'

const observerId = 'app.vezham.lab.foldobserve.xctrunner'
const plugin = 'PlugIns/Observe.xctest/Observe'
const options = { encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024 }
export const observerDigest = dir =>
  hash(
    JSON.stringify(
      manifest(dir).map(({ file, size, sha256 }) => ({ file, size, sha256 }))
    )
  )

// vx-bot/NOTE: XCTest uses a separate test runner. Pin every test product
// including its instructions, runner and plug-in. Use only
// reviewed test products and refuse to replace an unrelated installation.
const observer = env => {
  const dir = realpathSync(env.VX_XCTEST_PRODUCTS)
  const specs = readdirSync(dir).filter(f =>
    /^Observe_iphonesimulator[\d.]+-arm64\.xctestrun$/.test(f)
  )
  assert.equal(specs.length, 1)
  const spec = join(dir, specs[0])
  const runner = join(dir, 'Release-iphonesimulator/Observe-Runner.app')
  assert.equal(observerDigest(dir), env.VX_XCTEST_PRODUCTS_SHA256)
  assert.equal(digest(join(runner, plugin)), env.VX_OBSERVER_SHA256)
  assert.equal(
    execFileSync(
      '/usr/bin/plutil',
      [
        '-extract',
        'CFBundleIdentifier',
        'raw',
        '-o',
        '-',
        join(runner, 'Info.plist')
      ],
      options
    ).trim(),
    observerId
  )
  assert.match(env.EXACT_SIM, /^[0-9A-F]{8}-(?:[0-9A-F]{4}-){3}[0-9A-F]{12}$/i)
  const sim = (...a) =>
    execFileSync('/usr/bin/xcrun', ['simctl', ...a], options).trim()
  const check = () => {
    assert.equal(observerDigest(dir), env.VX_XCTEST_PRODUCTS_SHA256)
    const devices = JSON.parse(
      sim('list', 'devices', 'booted', '--json')
    ).devices
    assert.deepEqual(
      Object.values(devices)
        .flat()
        .map(x => x.udid),
      [env.EXACT_SIM]
    )
    if (sim('listapps', env.EXACT_SIM).includes(observerId)) {
      const app = sim('get_app_container', env.EXACT_SIM, observerId, 'app')
      assert.equal(digest(join(app, plugin)), env.VX_OBSERVER_SHA256)
    }
  }
  return { check, spec }
}

export const draftTrace = (stdout, method) => {
  const trace = stdout
    .split('\n')
    .filter(line =>
      /^\s*t =|^VX_DRAFT |^Test Case .*testBegin|^\*\* TEST EXECUTE/.test(line)
    )
  assert(trace.includes('** TEST EXECUTE SUCCEEDED **'))
  assert(trace.some(line => line.includes(method) && line.includes('passed')))
  const matches = trace.flatMap(line => [
    ...line.matchAll(/^VX_DRAFT width=(\d+) height=(\d+) split=(true|false)$/g)
  ])
  assert.equal(matches.length, 1)
  const [, w, h, split] = matches[0]
  return { trace, width: Number(w), height: Number(h), split: split === 'true' }
}

const exercise = async ({ root, label, method, pid, pin, spec }) => {
  const rss = []
  const started = performance.now()
  let failure
  const sample = () => {
    try {
      const rssKiB = Number(
        execFileSync(
          '/bin/ps',
          ['-p', String(pid), '-o', 'rss='],
          options
        ).trim()
      )
      assert(Number.isSafeInteger(rssKiB) && rssKiB > 0)
      rss.push([Math.round(performance.now() - started), rssKiB])
    } catch (error) {
      failure = error
    }
  }
  sample()
  const timer = setInterval(sample, 160)
  try {
    const { stdout } = await promisify(execFile)(
      '/usr/bin/xcodebuild',
      [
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
        join(root, label + '.xcresult')
      ],
      { timeout: 110000, maxBuffer: 16 * 1024 * 1024 }
    )
    sample()
    if (failure) throw failure
    return { rss, ...draftTrace(stdout, method) }
  } finally {
    clearInterval(timer)
  }
}

const measure = async (env, root) => {
  const { product, target } = verifyKit(
    env.VX_KIT_DIR,
    env.VX_KIT_NAME,
    env.VX_KIT_RECEIPT_SHA256
  )
  assert.equal(target, 'ios')
  const notes = product === 'notes'
  const client = simulatorKit(root, product, env)
  const probe = observer(env)
  const seed = startupSeed(product, root, env)
  const seedSHA256 = hash(seed)
  const method = notes ? 'testBeginNotes' : 'testBeginTodos'
  const file = product + '.sqlite'
  const rows = []
  let lab
  try {
    if (!notes) {
      assert.equal(digest(env.TODO_API_BIN), env.VX_TODO_API_SHA256)
      const site = join(root, 'site')
      mkdirSync(site)
      lab = await startLab(root, site, site, true)
    }
    for (let i = 1; i <= 3; i++) {
      const label = 'draft-' + i
      probe.check()
      const work = await client.visit({
        label,
        expected: notes
          ? ['1 note', 'Vezham Notes', 'On this device']
          : ['Choose a workspace', 'Signed out'],
        prepare(folder) {
          const db = join(folder, file)
          writeFileSync(db, seed, { flag: 'wx', mode: 0o600 })
          return notes
            ? { SIMCTL_CHILD_VX_NOTES_DATABASE: db }
            : {
                SIMCTL_CHILD_VX_TODO_DATABASE: db,
                SIMCTL_CHILD_VX_TODO_PORT: String(lab.port)
              }
        },
        async interact(_folder, owns, pid) {
          owns()
          const observation = await exercise({
            root,
            label,
            method,
            pid,
            pin: env.EXACT_SIM,
            spec: probe.spec
          })
          owns()
          rows.push({ label, pid, seedSHA256, method, ...observation })
        }
      })
      const path = join(work, file)
      assert.equal(
        hash(readClosedNotebook(path)),
        seedSHA256,
        'Draft changed SQLite'
      )
      unlinkSync(path)
      rmdirSync(work)
      console.log(label, product, 'verified')
    }
    probe.check()
    return {
      ...client.evidence(),
      kind: 'ios-draft',
      product,
      tool: env.VX_OBSERVER_SHA256,
      utc: new Date().toISOString(),
      rows
    }
  } finally {
    if (lab) await lab.stop()
  }
}

if (import.meta.main && process.argv[2] === '--digest') {
  assert.equal(process.argv.length, 3)
  console.log(observerDigest(process.env.VX_XCTEST_PRODUCTS))
} else if (import.meta.main) {
  assert.equal(process.argv.length, 2)
  const output = process.env.VX_IOS_DRAFT_REPORT
  assert(output && !lstatSync(output, { throwIfNoEntry: false }))
  const root = mkdtempSync(join(tmpdir(), 'vx-draft-'))
  try {
    const report = await measure(process.env, root)
    writeFileSync(output, JSON.stringify(report), { flag: 'wx', mode: 0o600 })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
