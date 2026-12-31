import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { stageNativeUI } from '../../../../vx/tools/native/exact3-stage.mjs'
import {
  digest,
  manifest
} from '../../../../vx/tools/release/exact3-payload.mjs'

const root = import.meta.dirname
const shared = resolve(root, '../../../../packages/vx/products/crm/src')

// vx-bot/NOTE: The build and transfer checks must stage the same sources.
// Only input hashes are compared. The caller's umask may differ between runs.
export const stageCRM = (dir, target) => {
  assert(['macos', 'ios', 'android'].includes(target))
  const config = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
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
