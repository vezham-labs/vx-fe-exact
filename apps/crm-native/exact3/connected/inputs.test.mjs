import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  checkStagedInputs,
  crmID,
  crmName,
  crmSimulator,
  recordIOS,
  stageCRM,
  verifyIOS
} from './inputs.mjs'

const fresh = t => {
  const dir = mkdtempSync(join(tmpdir(), 'crm-inputs-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return name => {
    const folder = join(dir, name)
    mkdirSync(folder)
    return folder
  }
}

test('the lab rejects an older iOS app, changed source and changed resources', t => {
  const make = fresh(t)
  const app = make('CRM Notes Lab.app')
  const binary = join(app, 'CRM Notes Lab')
  const plan = join(app, 'hello.plan')
  writeFileSync(binary, 'fixture')
  writeFileSync(plan, 'compiled view')
  const current = stageCRM(make('first'), 'ios')
  assert.throws(() => verifyIOS(app, current), { code: 'ENOENT' })
  recordIOS(app, current)
  verifyIOS(app, stageCRM(make('second'), 'ios'))
  for (const file of [
    'connected.ts',
    'ui.contract',
    'generated/contacts.generated.ts',
    'modules/crm-store/apple/CrmStore.swift'
  ]) {
    const stale = structuredClone(current)
    stale.find(row => row.file === file).sha256 = 'x'
    assert.throws(() => verifyIOS(app, stale), /Rebuild/)
  }
  writeFileSync(plan, 'different view')
  assert.throws(() => verifyIOS(app, current), /after compilation/)
  writeFileSync(plan, 'compiled view')
  writeFileSync(binary, 'different host')
  assert.throws(() => verifyIOS(app, current), /after compilation/)
})

test('Android staging includes the shared generated types and rejects changes', t => {
  const make = fresh(t)
  const dir = make('android')
  const inputs = stageCRM(dir, 'android')
  assert(
    inputs.some(row => row.file === 'modules/crm-store/android/CrmStore.kt')
  )
  checkStagedInputs(dir, inputs)
  writeFileSync(join(dir, 'generated/contacts.generated.ts'), 'stale schema')
  assert.throws(() => checkStagedInputs(dir, inputs), /changed since staging/)
})

test('the CRM receipt cannot redirect tools to another bundle', t => {
  const make = fresh(t)
  const products = make('products')
  const nested = join(products, 'output')
  const app = join(nested, crmName + '.app')
  mkdirSync(app, { recursive: true })
  const report = { verdict: 'pass', result: { identifier: crmID, bundle: app } }
  assert.equal(
    crmSimulator(products, JSON.stringify(report)),
    realpathSync(app)
  )
  report.result.identifier = 'app.vezham.wrong'
  assert.throws(() => crmSimulator(products, JSON.stringify(report)))
  report.result.identifier = crmID
  report.result.bundle = make('outside.app')
  assert.throws(
    () => crmSimulator(products, JSON.stringify(report)),
    /Unexpected product path/
  )
  report.result.bundle = app
  mkdirSync(join(nested, 'other.app'))
  assert.throws(
    () => crmSimulator(products, JSON.stringify(report)),
    /one simulator product/
  )
})
