import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

import { readRelease } from './install.mjs'
import { checkSwitches } from './switches.mjs'

const {
  VX_SWITCH_REPORT: path,
  VX_SIGNED_OUTPUT: dir,
  VX_SWITCH_RUN: run,
  VX_DEVICE_FAMILY: family
} = process.env
assert(
  path && isAbsolute(path),
  'Use an absolute path to the report from the tester'
)
assert(['iphone', 'ipad'].includes(family), 'Select one physical device family')
const { record } = readRelease(dir)
const report = JSON.parse(readFileSync(path, 'utf8'))
checkSwitches(report, {
  run,
  family,
  commit: record.commit,
  binarySHA256: record.binarySHA256
})
console.log(
  'Matched three bundled project boots in one process on',
  family,
  'at',
  record.commit
)
console.log(
  'Check task counts, Inventory behavior and reset state separately with the tester.'
)
