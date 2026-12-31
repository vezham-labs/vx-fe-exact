import assert from 'node:assert/strict'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { apps, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { copyForRecovery } from '../native-kit/exact3-work.mjs'
import { serializeReport, verifyLocalRollback } from './exact3-evidence.mjs'

const report = 'rollback.json'
const app = (dir, product) => join(dir, apps[product].executable + '.app')

export const archiveOptions = (env, action) => {
  const dir = env.VX_MAC_ARCHIVE
  const expected = env.VX_MAC_ARCHIVE_SHA256
  if (action !== '--replay' && dir === undefined && expected === undefined)
    return
  assert(env.GITHUB_ACTIONS !== 'true', 'Local archives only')
  assert(dir && isAbsolute(dir), 'Use an absolute VX_MAC_ARCHIVE path')
  const info = lstatSync(dir, { throwIfNoEntry: false })
  if (action === '--replay') {
    assert(info?.isDirectory(), 'Select a local rollback archive')
    assert.match(
      expected,
      /^[a-f0-9]{64}$/,
      'Specify the trusted rollback report SHA-256'
    )
  } else {
    assert(
      action === '--rollback' && expected === undefined,
      'Use the local rollback target to save an app'
    )
    assert(!info, 'Choose a new archive directory')
  }
  return { dir, expected }
}

// vx-bot/NOTE: Save only the unsigned app and its successful report. Never retain test homes or workspace data.
export const saveRollback = (dir, bundle, proof) => {
  const data = serializeReport(proof)
  verifyLocalRollback(proof.product, proof)
  mkdirSync(dir, { mode: 0o700 })
  try {
    copyForRecovery(bundle, app(dir, proof.product), proof.payload)
    writeFileSync(join(dir, report), data, { mode: 0o600, flag: 'wx' })
    return hash(data)
  } catch (error) {
    rmSync(dir, { force: true, recursive: true })
    throw error
  }
}

// vx-bot/NOTE: The digest comes from the original run. Never infer trust from a neighboring file or launch the archived app in place.
export const openRollback = ({ dir, expected }, product, current) => {
  const file = join(dir, report)
  assert(lstatSync(file).isFile(), 'Expected a regular rollback report')
  const bytes = readFileSync(file)
  assert.equal(hash(bytes), expected, 'Rollback report SHA-256 mismatch')
  const proof = JSON.parse(bytes)
  assert.equal(bytes.toString(), serializeReport(proof))
  verifyLocalRollback(product, proof)
  assert.deepEqual(
    current.inputs,
    proof.inputs,
    'Mac app inputs changed. Build a new rollback archive.'
  )
  assert.deepEqual(current.toolchain, proof.toolchain, 'Mac toolchain changed')
  const { restore, api } = proof.rollback
  assert.equal(current.restore, restore, 'Restore client changed')
  assert.equal(current.api, api, 'Go fixture changed')
  const bundle = app(dir, product)
  assert.deepEqual(
    manifest(bundle),
    proof.payload,
    'Archived Mac payload changed'
  )
  return { bundle, proof }
}

// vx-bot/NOTE: Never mint a build identifier for a replay. A successful replay cannot count as a second compilation.
export const replayResult = (proof, verifiedAt, rollback) => {
  assert.deepEqual(
    rollback,
    proof.rollback,
    'Recovery changed since the original build'
  )
  return {
    kind: 'rollback-replay',
    product: proof.product,
    commit: proof.commit,
    verifiedAt,
    originalBuildId: proof.buildId,
    rollbackFile: hash(serializeReport(proof)),
    rollback
  }
}

// vx-bot/NOTE: An older app running against a newer server is a separate
// compatibility check. Never change the archived receipt or credit a build.
export const apiCompatibility = (proof, verifiedAt, rollback, candidate) => {
  assert.equal(proof.product, 'todos')
  verifyLocalRollback('todos', proof)
  assert.match(verifiedAt, /^[a-f0-9]{40}$/)
  assert.match(candidate, /^[a-f0-9]{64}$/)
  assert.notEqual(
    candidate,
    proof.rollback.api,
    'Expected a different Go service'
  )
  assert.deepEqual(
    rollback,
    { ...proof.rollback, api: candidate },
    'Expected the full archived recovery sequence against the selected Go service'
  )
  return {
    kind: 'mac-api-compatibility',
    product: proof.product,
    commit: proof.commit,
    verifiedAt,
    originalBuildId: proof.buildId,
    rollbackFile: hash(serializeReport(proof)),
    originalApi: proof.rollback.api,
    rollback
  }
}

export const currentApiReference = env => {
  const originalApi = env.TODO_PREVIOUS_API_BIN
  const file = env.VX_MAC_API_REPORT
  const expected = env.VX_MAC_API_REPORT_SHA256
  assert(originalApi && isAbsolute(originalApi), 'Set TODO_PREVIOUS_API_BIN')
  assert(file && isAbsolute(file), 'Set VX_MAC_API_REPORT')
  assert.match(expected, /^[a-f0-9]{64}$/, 'Set VX_MAC_API_REPORT_SHA256')
  return { originalApi, file, expected }
}

// vx-bot/NOTE: A different server may be timed only after its own complete
// rollback rehearsal. Recompute the expected report from the retained app.
export const openApiCompatibility = (proof, { file, expected }, candidate) => {
  assert(lstatSync(file).isFile(), 'Expected a regular compatibility report')
  const bytes = readFileSync(file)
  assert.equal(hash(bytes), expected, 'Compatibility report SHA-256 mismatch')
  const { verifiedAt, rollback } = JSON.parse(bytes)
  const record = apiCompatibility(proof, verifiedAt, rollback, candidate)
  assert.equal(
    bytes.toString(),
    serializeReport(record),
    'Wrong compatibility report'
  )
  return { verifiedAt, originalApi: record.originalApi, report: expected }
}
