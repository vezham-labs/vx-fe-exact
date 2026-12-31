import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { hash } from '../native-kit/exact3-payload.mjs'
import { startupStats } from './ios-start.mjs'
import { emptySeedDigest, startupSeed } from './mobile-start.mjs'

const series = () =>
  [7955, 350, 300, 380, 290, 320].map((launchProxyMs, i) => ({
    label: i ? 'repeat-' + i : 'first',
    pid: 245 + i,
    treeSHA256: hash('frame' + i),
    revision: 2,
    viewport: [0, 0, 382, 644],
    launchProxyMs,
    rssKiB: 51000 + i,
    pendingFrames: 0,
    mainStallMs: 0
  }))

test('startup keeps the first launch separate and reports RSS in KiB', () => {
  const data = series()
  assert.deepEqual(startupStats(data), {
    firstMs: 7955,
    repeatMedianMs: 320,
    repeatMinMs: 290,
    repeatMaxMs: 380,
    maxObservedRssKiB: 51005
  })
  assert.deepEqual(data, series())
})

test('reject missing launches, duplicate processes, changing size or invalid metrics', () => {
  assert.throws(() => startupStats(series().slice(0, -1)))
  for (const change of [
    { label: 'repeat-2' },
    { pid: 245 },
    { rssKiB: 0 },
    { launchProxyMs: NaN },
    { revision: 0 },
    { viewport: [0, 0, 700, 460] },
    { treeSHA256: '' },
    { treeSHA256: hash('frame0') },
    { mainStallMs: -1 },
    { pendingFrames: 0.1 }
  ]) {
    const data = series()
    Object.assign(data[1], change)
    assert.throws(() => startupStats(data))
  }
})

test('build a fresh empty Todo database and bind Notes to the closed seed digest', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-start-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bytes = startupSeed('todos', dir, {})
  assert.equal(bytes.subarray(0, 16).toString(), 'SQLite format 3\0')
  const seed = join(dir, 'fixture.sqlite')
  writeFileSync(seed, bytes)
  const env = { VX_NOTES_SEED: seed, VX_NOTES_SEED_SHA256: hash(bytes) }
  assert.deepEqual(startupSeed('notes', dir, env), bytes)
  assert.throws(() =>
    startupSeed('notes', dir, { ...env, VX_NOTES_SEED_SHA256: hash('other') })
  )
  writeFileSync(seed + '-wal', 'in use')
  assert.throws(() => startupSeed('notes', dir, env), /Close the SQLite store/)
  assert.throws(() => startupSeed('unknown', dir, env))
})

test('a different SQLite writer changes just the scratch version field', t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-start-version-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const folder = () => mkdtempSync(join(root, 'copy-'))
  const dir = folder()
  const seed = startupSeed('todos', dir, {})
  const expected = Buffer.from(seed)
  expected.writeUInt32BE(3051002, 96)
  assert.equal(emptySeedDigest(folder(), '3.51.2'), hash(expected))
  assert.equal(emptySeedDigest(folder()), hash(seed))
  assert.throws(() => emptySeedDigest(folder(), '3.51.2.extra'))
  assert.throws(() => emptySeedDigest(folder(), '3.1000.2'))
  expected[120] ^= 1
  assert.notEqual(emptySeedDigest(folder(), '3.51.2'), hash(expected))
})
