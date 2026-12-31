import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const sequence = [0, 130, 180, 0]
const sourceSHA =
  '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec'

// vx-bot/NOTE: Use the simulator driver from the reviewed testing kit. No app target links this tool.
export const hinge = ({ cli, sim, hash, scratch, udid }) => {
  const source = fileURLToPath(new URL('./hinge_helper.m', import.meta.url))
  assert.equal(hash(source), sourceSHA, 'Unexpected Exact hinge driver')
  const file = join(scratch, 'hinge_helper')
  cli(
    'xcrun',
    '-sdk',
    'iphonesimulator',
    'clang',
    '-arch',
    'arm64',
    '-mios-simulator-version-min=17.0',
    '-O2',
    '-fobjc-arc',
    '-DEXACT_AGENT',
    '-framework',
    'CoreMotion',
    '-framework',
    'Foundation',
    '-framework',
    'IOKit',
    '-framework',
    'CoreFoundation',
    '-o',
    file,
    source
  )
  cli('codesign', '-f', '-s', '-', file)
  return angle => {
    assert(sequence.includes(angle))
    const reading = sim('spawn', udid, file, 'fold', String(angle))
    assert(reading && Number.isFinite(Number(reading)), 'No hinge reading')
    return Number(reading)
  }
}
