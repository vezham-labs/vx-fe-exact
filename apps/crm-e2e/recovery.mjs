import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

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
