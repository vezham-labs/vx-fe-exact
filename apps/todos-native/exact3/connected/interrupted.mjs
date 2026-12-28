import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs, { readFileSync, statSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

import { migrate, readDatabase } from './migrate.mjs'

// vx-bot/NOTE: Only the disposable child exits at the point between publication and cleanup.
// The application and the normal converter have no fault-injection switch.
const stopped = 73
if (import.meta.main) {
  const [mode, direction, source, published] = process.argv.slice(2)
  assert.equal(mode, '--stop-after-link')
  const link = fs.linkSync
  fs.linkSync = (partial, output) => {
    assert.equal(output, published)
    assert(partial.endsWith('.partial'))
    link(partial, output)
    process.exit(stopped)
  }
  syncBuiltinESMExports()
  migrate(source, published, direction)
  assert.fail('Publication did not stop')
}

export const recoverInterrupted = (source, destination, direction) => {
  const before = readFileSync(source)
  const { entries } = readDatabase(source)
  const published = destination + '.interrupted'
  const result = spawnSync(
    process.execPath,
    [import.meta.filename, '--stop-after-link', direction, source, published],
    { encoding: 'utf8', timeout: 30000 }
  )
  if (result.error) throw result.error
  assert.equal(result.status, stopped, result.stderr)
  assert.equal(statSync(published).nlink, 2)
  const original = readFileSync(published)
  const copy = migrate(published, destination, 'recover')
  assert.deepEqual(copy, { version: direction === 'upgrade' ? 2 : 1, entries })
  assert.equal(statSync(destination).nlink, 1)
  assert.equal(statSync(published).nlink, 2)
  assert.deepEqual(readFileSync(published), original)
  assert.deepEqual(readFileSync(source), before)
  console.log(
    'PASS recovered interrupted SQLite',
    direction,
    'without changing either original'
  )
  return copy
}
