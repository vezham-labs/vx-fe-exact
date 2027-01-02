import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { sha256 } from './api-build.mjs'

// vx-bot/NOTE: Product tests and the release rehearsal share these checks without importing each other.
const contract = file =>
  sha256(
    readFileSync(
      new URL('../../../packages/vx/products/' + file, import.meta.url)
    )
  )
export const recoveryBinaries = (out = process.env.VX_API_OUTPUT) => {
  assert(
    out && isAbsolute(out),
    'Set VX_API_OUTPUT to the trusted Go recovery directory'
  )
  const path = file => join(out, file)
  const report = JSON.parse(readFileSync(path('passed.json'), 'utf8'))
  assert.equal(report.kind, 'local-workspace-recovery')
  assert.deepEqual(report.phases, [
    'baseline',
    'upgrade',
    'rollback',
    'restore'
  ])
  assert.equal(report.previous.crmSchema, null)
  assert.equal(report.previous.schema, report.candidate.schema)
  assert.equal(report.crmVersionBeforeReplay, 1)
  assert.equal(report.crmVersion, 1)
  assert.equal(report.todoChanges, 3)
  assert.equal(
    report.candidate.schema,
    contract('todos/src/generated/openapi.v1.json')
  )
  assert.equal(
    report.candidate.crmSchema,
    contract('crm/src/generated/crm.openapi.v1.json')
  )
  assert.deepEqual(report.repeat, report.candidate)
  assert.notEqual(report.previous.executable, report.candidate.executable)
  const slots = ['previous', 'candidate', 'repeat']
  const binary = slot => {
    assert(slots.includes(slot))
    const file = path(slot)
    assert(lstatSync(file).isFile())
    assert.equal(
      sha256(readFileSync(file)),
      report[slot].executable,
      'Unexpected Go build for ' + slot
    )
    return file
  }
  for (const slot of slots) binary(slot)
  return binary
}
