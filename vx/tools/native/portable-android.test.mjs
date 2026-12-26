import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { hash } from './connected-driver.mjs'
import { copyLabRunner } from './lab-runner-files.mjs'
import { loadAndroidKit, runAndroidSuite } from './portable-android.mjs'

const check = { op: 'expect-text', target: 'count', value: '1 note' }
const reload = { op: 'reload', line: 2 }
const scenario = 'save and reopen'
const sample = (steps = [check, reload, check]) => ({
  tests: [{ name: scenario, steps }],
  properties: []
})
const prepare = t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-android-lab-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (name, text) => {
    const path = join(dir, name)
    writeFileSync(path, text)
    return hash(path)
  }
  const build = {
    project: 'notes-native',
    bundle: 'app.vezham.notes',
    abi: 'arm64-v8a',
    trust: 'development',
    run: '42',
    attempt: '1',
    commit: 'a'.repeat(40),
    exact: 'b'.repeat(40),
    scenario,
    sha256: put('notes-native.apk', 'test fixture'),
    suiteSHA256: put('suite.json', JSON.stringify(sample()))
  }
  const stage = (diff = {}) =>
    put('build.json', JSON.stringify({ ...build, ...diff }))
  return { dir, stage, put }
}

test('the downloaded runner loads in isolation and rejects an unreviewed manifest before starting the emulator', t => {
  const { dir } = prepare(t)
  copyLabRunner(dir, ['portable-android', 'simulator'])
  const result = spawnSync(
    process.execPath,
    ['vx/tools/native/portable-android.mjs', 'notes-native'],
    {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
      env: { PATH: process.env.PATH, HOME: dir }
    }
  )
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Set VX_ANDROID_BUILD_SHA256/)
})

test('Android requires the approved manifest, APK, suite and Notes restart', t => {
  const { dir, stage, put } = prepare(t)
  const load = digest => loadAndroidKit(dir, 'notes-native', digest)
  const good = stage()
  assert.deepEqual(load(good).suite, sample())
  assert.throws(() => loadAndroidKit(dir, 'todos-native', good))
  assert.throws(() => loadAndroidKit(dir, 'native-go', good))
  for (const changed of [
    { attempt: '0' },
    { commit: 'bad' },
    { trust: 'release' },
    { bundle: 'other' },
    { abi: 'x86' },
    { scenario: 'wrong' }
  ])
    assert.throws(() => load(stage(changed)))
  stage({ attempt: '2' })
  assert.throws(() => load(good), /manifest/)
  stage()
  const suiteSHA256 = put('suite.json', JSON.stringify(sample([check])))
  assert.throws(() => load(good), /suite/)
  assert.throws(() => load(stage({ suiteSHA256 })), /restart/)
  put('notes-native.apk', 'different')
  assert.throws(() => load(stage()), /APK/)
})

test('Android closes each process, keeps one store and verifies persisted content in the second process', async () => {
  const run = async (pids, second = '1 note') => {
    const events = []
    const result = await runAndroidSuite(sample(), {
      verify: () => events.push('verified'),
      launch: async ({ first, name, seed }) => {
        assert.match(name, /^suite-[0-9a-f-]+$/)
        events.push({ first, name, seed })
        return {
          pid: pids[seed - 1],
          ask: async ({ op }) =>
            op === 'clock'
              ? { settled: true }
              : {
                  nodes: [
                    {
                      props: {
                        testId: 'count',
                        text: first ? '1 note' : second
                      }
                    }
                  ]
                },
          close: async () => events.push('closed')
        }
      }
    })
    const { name } = events[1]
    assert.deepEqual(events, [
      'verified',
      { first: true, name, seed: 1 },
      'closed',
      'verified',
      { first: false, name, seed: 2 },
      'closed',
      'verified'
    ])
    return result
  }
  assert.deepEqual(await run([3, 4]), {
    test: scenario,
    steps: 3,
    assertions: 2,
    launches: 2,
    pids: [3, 4]
  })
  await assert.rejects(run([3, 3]), /fresh Android process/)
  await assert.rejects(run([3, 4], '0 notes'), /expect-text/)
})
