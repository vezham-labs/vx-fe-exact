import assert from 'node:assert/strict'
import { once } from 'node:events'
import { lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { sha256 } from '../../vx/tools/release/api-build.mjs'

const contract = file =>
  sha256(
    readFileSync(new URL('../../packages/vx/products/' + file, import.meta.url))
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

export const receipt = (folder, operation, draft) => {
  const db = new DatabaseSync(
    join(folder, 'crm.sqlite.workspaces', 'north.sqlite'),
    { readOnly: true }
  )
  try {
    const rows = sql =>
      db
        .prepare(sql)
        .all()
        .map(row => ({ ...row }))
    assert.deepEqual(rows('SELECT contact, version, note FROM crm_notes'), [
      { contact: 1, version: 1, note: draft }
    ])
    assert.deepEqual(
      rows('SELECT account, operation, version FROM crm_receipts'),
      [{ account: 'alice', operation, version: 1 }]
    )
  } finally {
    db.close()
  }
}

export const bind = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

export const setMembership = (fixture, role = 'editor') => {
  fixture.policy()
  const data = JSON.parse(readFileSync(fixture.file, 'utf8'))
  for (const m of data.members)
    m.crm_workspaces =
      m.account === 'bob'
        ? { north: 'editor' }
        : { south: 'reader', ...(role ? { north: role } : {}) }
  writeFileSync(fixture.file + '.next', JSON.stringify(data), { mode: 0o600 })
  renameSync(fixture.file + '.next', fixture.file)
}
