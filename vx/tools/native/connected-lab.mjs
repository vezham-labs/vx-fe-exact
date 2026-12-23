import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  rmdirSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { isFamily } from '../../../apps-internals/native-go/tools/lab/jobs.mjs'
import { verifyConnected } from './connected-check.mjs'
import { drive, hash } from './connected-driver.mjs'
import { scenarios } from './connected-scenarios.mjs'

process.umask(0o077)
const [family] = process.argv.slice(2)
assert(isFamily(family), 'Select iphone, ipad, duo or android')
const dir = join(import.meta.dirname, '../../..')
const plan = JSON.parse(readFileSync(join(dir, 'plan.json')))
const { run, commit, attempt, service, exact, port } = plan
const binary = join(dir, 'connected-go')
assert.equal(hash(binary), service)
assert.equal(port, 48786)
const platform = family === 'android' ? 'android' : 'ios'
const inputs = ['todos', 'reminders'].map(product => {
  const matches = plan.builds.filter(
    x => x.product === product && x.platform === platform
  )
  assert.equal(matches.length, 1)
  const [build] = matches
  assert.equal(build.file, product + (platform === 'ios' ? '.zip' : '.apk'))
  assert.equal(build.bundle, 'app.vezham.' + product + '.lab')
  for (const [key, value] of Object.entries({
    run,
    commit,
    attempt,
    exact,
    port
  }))
    assert.equal(build[key], value)
  const path = join(dir, platform, build.file)
  assert.equal(hash(path), build.sha256)
  return { build, path }
})

const checkFold = async ({ fold, session, id, text, action }) => {
  const poses = []
  try {
    for (const requested of [0, 130, 180, 0]) {
      fold(requested)
      for (let i = 0; ; i++) {
        assert(i < 80, 'Duo did not settle at ' + requested)
        if (i) await delay(125)
        const { angle, inner, ready } = await session.ask({
          op: 'layout',
          simulatorRotation: true
        })
        const { env, viewport } = await session.ask({ op: 'layout' })
        const posture = env['device-posture']
        const segments =
          env['horizontal-viewport-segments'] *
          env['vertical-viewport-segments']
        const bent = requested === 130
        if (
          !ready ||
          inner !== requested > 0 ||
          !Number.isFinite(angle) ||
          !(bent
            ? angle > 1 && angle < 179
            : Math.abs(angle - requested) < 1) ||
          posture !== (bent ? 'folded' : 'continuous') ||
          segments !== (bent ? 2 : 1)
        )
          continue
        const nodes = await session.tree()
        const props = target =>
          nodes.find(n => n.props.testId === target)?.props
        assert.equal(props(id)?.value, text)
        assert(props(action) && !props(action).disabled)
        assert(viewport.w > 0 && viewport.h > 0)
        poses.push({
          requested,
          angle,
          segments,
          posture,
          width: viewport.w,
          height: viewport.h,
          draftRetained: true,
          actionEnabled: true
        })
        console.log('Duo', angle, posture, viewport.w, viewport.h)
        break
      }
    }
    assert.equal(poses[0].width, poses[3].width)
    assert(poses[2].width > poses[0].width)
    return poses
  } finally {
    if (poses.length < 4) fold(0)
  }
}

const report = { family, run, attempt, commit, service, exact, products: [] }
const execute = async ({ model, runtime, install, fold }) => {
  Object.assign(report, { model, runtime })
  for (const { build, path } of inputs) {
    const { product } = build
    console.log('Verifying', build.bundle)
    const app = await install(build, path)
    const result = { ...build, installed: app.digest, launches: [], checks: [] }
    await verifyConnected({
      product,
      workspaces: product === 'todos',
      binary,
      port,
      record: check => {
        result.checks.push(check)
        console.log(check)
      },
      launch: async options => {
        assert.equal(options.seed, result.launches.length + 1)
        const session = await app.launch(options)
        result.launches.push(session.pid)
        return session
      },
      inspect: async (session, id, text, action) => {
        const { viewport } = await session.ask({ op: 'layout' })
        assert(viewport.w > 0 && viewport.h > 0)
        result.viewport = { width: viewport.w, height: viewport.h }
        if (fold)
          result.poses = await checkFold({ fold, session, id, text, action })
      }
    })
    app.verify()
    assert.deepEqual(result.checks, Object.values(scenarios[product]))
    assert.equal(result.launches.length, product === 'todos' ? 4 : 5)
    assert.equal(new Set(result.launches).size, result.launches.length)
    if (family === 'duo') assert.equal(result.poses.length, 4)
    report.products.push(result)
  }
}
const controller = new AbortController()
for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM'])
  process.once(signal, () => controller.abort())
const lease = join(homedir(), 'VezhamSim', '.active')
mkdirSync(lease)
let scratch
try {
  scratch = mkdtempSync('/tmp/vx-connected-')
  await drive({ signal: controller.signal, family, scratch, port, execute })
  controller.signal.throwIfAborted()
  report.shutdown = true
  report.completed = new Date().toISOString()
  const result = join(dir, family + '-passed.json')
  writeFileSync(result, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  console.log('PASS', family, run, hash(result))
} finally {
  try {
    if (scratch) rmSync(scratch, { recursive: true, force: true })
  } finally {
    rmdirSync(lease)
  }
}
