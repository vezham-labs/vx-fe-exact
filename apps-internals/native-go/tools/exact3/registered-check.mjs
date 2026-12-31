import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  packetFor,
  registered,
  sha,
  updates
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'

// vx-bot/NOTE: Local simulator testing only. Use the same packet validation
// and session order as the live bridge. No peer can select a test or a path.
export const runInteractions = async ({
  platform,
  initial,
  apply,
  kit,
  device,
  root,
  exercise
}) => {
  assert(registered && process.argv[2] === '--interactions')
  assert.equal(initial.generation, 0)
  assert.equal(initial.state, 'ready')
  const fixture = readFileSync(platform + '.json')
  const { project, packets } = JSON.parse(fixture)
  assert.equal(project, registered)
  assert.equal(packets.length, updates.length)
  let current = initial
  let checks
  for (const data of packets) {
    const { packet, digest, payload } = packetFor(data, current, platform)
    const result = await apply({ digest, payload, packet })
    assert.deepEqual(result, {
      ...current,
      project: data.project,
      generation: packet.generation,
      digest
    })
    current = result
    if (data.project === registered) {
      assert(!checks)
      checks = await exercise(current)
      assert(checks?.length > 0)
    }
  }
  assert(checks && current.project === 'notes')
  const report = {
    format: 1,
    project,
    kit,
    device,
    fixture: sha(fixture),
    pid: initial.pid,
    checks,
    final: current
  }
  writeFileSync(
    join(root, 'interactions.json'),
    JSON.stringify(report, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 }
  )
  console.log(
    'PASS registered interactions',
    registered,
    device.family,
    checks.length,
    root
  )
  return { status: current }
}
