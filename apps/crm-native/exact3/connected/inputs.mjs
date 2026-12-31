import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

import { simulatorOutput } from '../../../../vx/tools/native-kit/exact3-lab.mjs'
import {
  digest,
  manifest
} from '../../../../vx/tools/native-kit/exact3-payload.mjs'
import { stageNativeUI } from '../../../../vx/tools/native-kit/exact3-stage.mjs'

export const crmID = 'app.vezham.crm.exact3.lab'
export const crmName = 'CRM Notes Lab'

// vx-bot/NOTE: The compiler receipt confirms a single staged app. It cannot choose which path a system tool will open.
export const crmSimulator = (products, receipt) => {
  const report = JSON.parse(receipt)
  assert.equal(report.verdict, 'pass')
  assert.equal(report.result.identifier, crmID)
  const app = simulatorOutput(products, report.result.bundle)
  assert.equal(basename(app), crmName + '.app')
  return app
}

const root = import.meta.dirname
const shared = resolve(root, '../../../../packages/vx/products/crm/src')

// vx-bot/NOTE: The build and transfer checks must stage the same sources.
// Only input hashes are compared. The caller's umask may differ between runs.
export const stageCRM = (dir, target) => {
  assert(['macos', 'ios', 'android'].includes(target))
  const config = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
  assert.equal(config.app.id, crmID)
  config.host = { [target]: config.host[target] }
  writeFileSync(join(dir, 'app.json'), JSON.stringify(config))
  stageNativeUI(dir, target)
  const mod = 'modules/crm-store'
  const android = target === 'android'
  mkdirSync(join(dir, mod, android ? 'android' : 'apple'), { recursive: true })
  for (const file of [
    'app.contract',
    mod + '/module.contract',
    mod + (android ? '/android/CrmStore.kt' : '/apple/CrmStore.swift')
  ])
    copyFileSync(join(root, file), join(dir, file))
  const source = readFileSync(join(root, 'app.ts'), 'utf8')
  assert.equal(source.split('@vx/crm/connected').length, 2)
  writeFileSync(
    join(dir, 'app.ts'),
    source.replace('@vx/crm/connected', './connected')
  )
  mkdirSync(join(dir, 'generated'))
  for (const name of ['connected.ts', 'generated/contacts.generated.ts'])
    copyFileSync(join(shared, name), join(dir, name))
  return manifest(dir).map(({ file, sha256 }) => ({ file, sha256 }))
}

export const checkStagedInputs = (dir, inputs) => {
  for (const { file, sha256 } of inputs)
    assert.equal(
      digest(join(dir, file)),
      sha256,
      file + ' changed since staging'
    )
}

const receiptFile = app => join(dirname(app), 'crm-ios-inputs.json')
export const recordIOS = (app, inputs) => {
  writeFileSync(
    receiptFile(app),
    JSON.stringify({ inputs, bundle: manifest(app) }),
    { flag: 'wx', mode: 0o600 }
  )
}
export const verifyIOS = (app, inputs) => {
  const proof = JSON.parse(readFileSync(receiptFile(app), 'utf8'))
  assert.deepEqual(
    proof.inputs,
    inputs,
    'Rebuild the iOS app after changing CRM inputs'
  )
  assert.deepEqual(
    proof.bundle,
    manifest(app),
    'The iOS app changed after compilation'
  )
}

export const checkBundleInfo = receipt => {
  const info = JSON.parse(receipt)
  assert.equal(info.CFBundleIdentifier, crmID)
  assert.equal(info.CFBundleExecutable, crmName)
}
export const checkAndroidReceipt = android => {
  const check = JSON.parse(readFileSync(join(android, 'check.json'), 'utf8'))
  assert.equal(check.verdict, 'pass')
  assert.equal(check.result.errors, 0)
  assert.deepEqual(check.findings, [])
  assert.deepEqual(check.receipt.argv, [
    'exact',
    'check',
    'android',
    '--strict',
    '--json'
  ])
}
