import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { sha256 } from '../../vx/tools/release/api-build.mjs'
import { startAPI } from '../crm-native/lab/go.mjs'

const draft = 'Call after the upgrade'
const owner = 'vx.crm.1/alice/north/1'

const inputs = () => {
  const out = process.env.VX_API_OUTPUT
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
  assert.equal(
    report.candidate.crmSchema,
    sha256(
      readFileSync(
        new URL(
          '../../packages/vx/products/crm/src/generated/crm.openapi.v1.json',
          import.meta.url
        )
      )
    )
  )
  assert.deepEqual(report.repeat, report.candidate)
  assert.notEqual(report.previous.executable, report.candidate.executable)
  const binary = slot => {
    const file = path(slot)
    assert(lstatSync(file).isFile())
    assert.equal(
      sha256(readFileSync(file)),
      report[slot].executable,
      'Unexpected Go build for ' + slot
    )
    return file
  }
  for (const slot of ['previous', 'candidate', 'repeat']) binary(slot)
  return binary
}

const saved = async (page, fixture) => {
  const { origins } = await page.context().storageState({ indexedDB: true })
  assert(!fixture.hasSecret(JSON.stringify(origins)))
  const data = origins.find(o => o.origin === new URL(page.url()).origin)
  const db = data.indexedDB.find(row => row.name === 'vx.crm.pending')
  const store = db.stores.find(row => row.name === 'notes')
  const record = store.records.find(row => row.key === owner)
  return JSON.parse(record.value)
}

const receipt = (folder, operation) => {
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

// vx-bot/NOTE: One browser profile keeps the queue across all five service starts.
// Keep the original workspace databases. Switch the grants with the executable.
export const verifyServiceRollback = async ({
  folder,
  port,
  fixture,
  policy,
  login,
  save,
  click,
  see
}) => {
  const binary = inputs()
  let stop
  const start = async slot => {
    await stop?.()
    const legacy = slot === 'previous'
    if (legacy) fixture.policy()
    else policy()
    stop = await startAPI(folder, port, fixture.file, true, {
      binary: binary(slot),
      probe: legacy ? 'changes?after=0' : 'crm/contacts/1'
    })
  }
  try {
    await start('candidate')
    const page = await login('subject-01', 390)
    const context = page.context()
    const hidden = async () => {
      await expect(page.getByText(draft)).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Sync', exact: true })
      ).toHaveCount(0)
    }
    await context.setOffline(true)
    await save(page, draft)
    const queued = await saved(page, fixture)
    const { operation } = queued.pending
    assert.deepEqual(queued.scope, {
      account: 'alice',
      workspace: 'north',
      contact: 1
    })
    assert(
      operation && queued.pending.base === 0 && queued.pending.note === draft
    )
    await context.setOffline(false)

    const enter = async (slot, subject) => {
      await start(slot)
      await page.reload()
      await see(page, 'Sign in')
      await hidden()
      fixture.next(subject)
      const read = page.waitForResponse(
        r =>
          r.request().method() === 'GET' &&
          new URL(r.url()).pathname ===
            '/api/v1/workspaces/north/crm/contacts/1'
      )
      await click(page, 'Sign in')
      assert.equal((await read).status(), slot === 'previous' ? 404 : 200)
    }
    const rollback = async subject => {
      await enter('previous', subject)
      await see(page, 'Session unavailable. Check your access and try again.')
      await hidden()
      await expect(page.getByLabel('New note')).toHaveCount(0)
      assert.deepEqual(await saved(page, fixture), queued)
    }
    await rollback('subject-02')
    await enter('candidate', 'subject-02')
    await see(page, 'bob')
    await see(page, 'Revision 0')
    await hidden()
    assert.deepEqual(await saved(page, fixture), queued)
    assert.equal(fixture.writes.length, 0)
    console.log(
      'PASS pre-CRM service and a different editor preserved the unsent private operation'
    )

    await click(page, 'Sign out')
    await see(page, 'Sign in')
    fixture.next('subject-01')
    await click(page, 'Sign in')
    await see(page, 'Recovered a queued change.')
    await see(page, draft)
    fixture.drop()
    await click(page, 'Sync')
    await see(page, 'No confirmation. Retry the queued change.')
    assert(fixture.lost)
    assert.equal(fixture.writes.length, 1)
    assert.deepEqual(JSON.parse(fixture.writes[0]), queued.pending)
    receipt(folder, operation)
    await rollback('subject-01')
    receipt(folder, operation)
    assert.equal(fixture.writes.length, 1)
    console.log(
      'PASS lost acknowledgement survived a second downgrade with one SQLite receipt'
    )

    await enter('repeat', 'subject-01')
    await see(page, 'Recovered a queued change.')
    assert.deepEqual(await saved(page, fixture), queued)
    await click(page, 'Sync')
    await see(page, 'Up to date')
    await see(page, 'Revision 1')
    await page.reload()
    await see(page, 'Revision 1')
    await see(page, draft)
    assert.equal(fixture.check(), 6)
    assert.equal(fixture.writes.length, 2)
    assert.equal(fixture.writes[0], fixture.writes[1])
    const restored = await saved(page, fixture)
    assert.equal(restored.pending, null)
    assert.deepEqual(restored.accepted, { version: 1, note: draft })
    receipt(folder, operation)
    console.log(
      'PASS re-upgrade and identical retry cleared the queue with one note revision and one receipt'
    )
  } finally {
    await stop?.()
  }
}
