import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readClosedNotebook } from '../../../apps/notes-native/exact3/mobile-session.mjs'
import { writeDatabase } from '../../../apps/todos-native/exact3/connected/migrate.mjs'
import { hash } from '../native-kit/exact3-payload.mjs'

export const repeats = 5
export const settleMs = 20_000

export const startupSeed = (product, folder, env) => {
  if (product === 'notes') {
    // vx-bot/NOTE: Use the closed synthetic seed from the matching recovery run.
    assert.match(env.VX_NOTES_SEED_SHA256 ?? '', /^[a-f0-9]{64}$/)
    const bytes = readClosedNotebook(env.VX_NOTES_SEED)
    assert.equal(hash(bytes), env.VX_NOTES_SEED_SHA256, 'Unexpected Notes seed')
    return bytes
  }
  assert.equal(product, 'todos')
  const db = join(folder, 'empty.sqlite')
  writeDatabase(db, [])
  return readClosedNotebook(db)
}

const sqliteWriter = version => {
  assert.match(version, /^3\.\d{1,3}\.\d{1,3}$/)
  const [, minor, patch] = version.split('.').map(Number)
  return 3000000 + minor * 1000 + patch
}

// vx-bot/NOTE: Reproduce only the writer version in a private reference buffer.
// Never rewrite the simulator seed or normalize any supplied database.
export const emptySeedDigest = (folder, version = process.versions.sqlite) => {
  const reference = startupSeed('todos', folder, {})
  assert.equal(
    reference.readUInt32BE(96),
    sqliteWriter(process.versions.sqlite)
  )
  reference.writeUInt32BE(sqliteWriter(version), 96)
  return hash(reference)
}

export const verifyStartupSeed = (
  report,
  product,
  expectedNotes,
  sqliteVersion
) => {
  assert.match(report.seedSHA256, /^[a-f0-9]{64}$/)
  if (product === 'notes') {
    assert.equal(report.seedSHA256, expectedNotes, 'Different Notes input')
  } else {
    const root = mkdtempSync(join(tmpdir(), 'vx-start-seed-'))
    try {
      assert.equal(
        report.seedSHA256,
        emptySeedDigest(root, sqliteVersion),
        'Different Todo input'
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
}

export const summarizeLaunches = (launches, time) => {
  assert.equal(launches.length, repeats + 1)
  const later = launches
    .slice(1)
    .map(time)
    .sort((a, b) => a - b)
  return {
    firstMs: time(launches[0]),
    repeatMedianMs: later[2],
    repeatMinMs: later[0],
    repeatMaxMs: later[4],
    maxObservedRssKiB: Math.max(...launches.map(x => x.rssKiB))
  }
}
