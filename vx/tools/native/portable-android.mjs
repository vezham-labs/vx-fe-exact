import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

import { drive, hash } from './connected-driver.mjs'
import { acrossLaunches, replay } from './simulator.mjs'

export const loadAndroidKit = (dir, project, expected) => {
  assert(
    ['notes-native', 'todos-native'].includes(project),
    'Choose notes-native or todos-native'
  )
  assert(isAbsolute(dir), 'Use an absolute VX_ANDROID_KIT path')
  assert.match(
    expected ?? '',
    /^[a-f0-9]{64}$/,
    'Set VX_ANDROID_BUILD_SHA256 from the workflow summary'
  )
  const metadata = join(dir, 'build.json')
  assert.equal(hash(metadata), expected, 'Unexpected Android build manifest')
  const build = JSON.parse(readFileSync(metadata, 'utf8'))
  assert.equal(build.project, project)
  assert.equal(build.bundle, 'app.vezham.' + project.slice(0, -7))
  assert.equal(build.abi, 'arm64-v8a')
  assert.equal(build.trust, 'development')
  for (const ref of [build.commit, build.exact])
    assert.match(ref, /^[a-f0-9]{40}$/)
  for (const id of [build.run, build.attempt]) assert.match(id, /^[1-9]\d*$/)
  const apk = join(dir, project + '.apk')
  const file = join(dir, 'suite.json')
  assert.equal(hash(apk), build.sha256, 'Unexpected Android APK')
  assert.equal(hash(file), build.suiteSHA256, 'Unexpected Contract suite')
  const suite = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(suite.tests.length, 1)
  const [test] = suite.tests
  assert.equal(test.name, build.scenario)
  assert(test.name?.length > 0)
  const restarts = test.steps.filter(step => step.op === 'reload').length
  assert.equal(
    restarts,
    project === 'notes-native' ? 1 : 0,
    'Unexpected restart coverage'
  )
  return { build, apk, suite }
}

// vx-bot/NOTE: Relaunch with a new seed, a new process and the same disposable store.
export const runAndroidSuite = async (suite, app) => {
  const name = 'suite-' + randomUUID()
  const pids = []
  const results = await acrossLaunches(suite, async (part, index) => {
    app.verify()
    const session = await app.launch({
      first: index === 0,
      seed: index + 1,
      name
    })
    try {
      const { pid } = session
      assert(
        Number.isSafeInteger(pid) && pid > 0 && !pids.includes(pid),
        'Expected a fresh Android process'
      )
      pids.push(pid)
      return await replay(part, session.ask)
    } finally {
      await session.close()
    }
  })
  app.verify()
  return { ...results, pids }
}

const main = async () => {
  const dir =
    process.env.VX_ANDROID_KIT ?? resolve(import.meta.dirname, '../../..')
  const project = process.argv[2]
  const { build, apk, suite } = loadAndroidKit(
    dir,
    project,
    process.env.VX_ANDROID_BUILD_SHA256
  )
  const controller = new AbortController()
  const { signal } = controller
  for (const name of ['SIGINT', 'SIGHUP', 'SIGTERM'])
    process.once(name, () => controller.abort())
  const lease = join(homedir(), 'VezhamSim', '.active')
  mkdirSync(lease)
  try {
    let report
    await drive({
      family: 'android',
      signal,
      execute: async ({ model, runtime, install }) => {
        const app = await install(build, apk)
        assert.equal(app.digest, build.sha256)
        const result = await runAndroidSuite(suite, app)
        report = {
          ...build,
          ...result,
          model,
          runtime,
          deviceKind: 'emulator',
          installedSHA256: app.digest
        }
      }
    })
    signal.throwIfAborted()
    assert(report)
    const file = join(dir, 'android-passed-' + Date.now() + '.json')
    writeFileSync(
      file,
      JSON.stringify(
        { ...report, shutdown: true, passedAt: new Date().toISOString() },
        null,
        2
      ) + '\n',
      { flag: 'wx', mode: 0o600 }
    )
    console.log(
      'PASS',
      project,
      report.steps,
      'steps',
      report.assertions,
      'assertions',
      report.launches,
      'launches',
      file,
      hash(file)
    )
  } finally {
    rmdirSync(lease)
  }
}

if (import.meta.main) await main()
