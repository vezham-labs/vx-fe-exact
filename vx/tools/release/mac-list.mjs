import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { digest, hash } from '../native-kit/exact3-payload.mjs'
import { createBuildRoot } from '../native-kit/exact3-work.mjs'
import {
  archiveOptions,
  currentApiReference,
  openApiCompatibility
} from './exact3-archive.mjs'
import { serializeReport } from './exact3-evidence.mjs'

export const listOptions = (env, args) => {
  const [product, mode] = args
  assert(product === 'todos' || product === 'notes')
  const todos = product === 'todos'
  assert.deepEqual(
    args,
    todos && mode === '--current-api' ? [product, mode] : [product]
  )
  assert.notEqual(env.CI_XCODE_CLOUD, 'TRUE', 'Local archives only')
  const archive = archiveOptions(env, '--replay')
  const report = env.VX_MAC_REPORT
  assert(
    report && isAbsolute(report) && !existsSync(report),
    'Set VX_MAC_REPORT to a new absolute file'
  )
  const restore = todos ? env.TODO_RESTORE_MAC : env.NOTES_MAC_APP
  assert(restore && isAbsolute(restore), 'Select the original restore client')
  if (todos)
    assert(env.TODO_API_BIN && isAbsolute(env.TODO_API_BIN), 'Set TODO_API_BIN')
  const reference = mode ? currentApiReference(env) : undefined
  return { product, archive, report, reference }
}

// vx-bot/NOTE: A measurement can cite the original build. It cannot count as another compilation or recovery.
export const measureList = async (inspect, measure) => {
  const { folder, ...before } = inspect()
  const { proof, verifiedAt, api, compatibility } = before
  const performance = await measure(folder, proof)
  const { folder: recheck, ...after } = inspect()
  assert.notEqual(recheck, folder)
  assert.deepEqual(
    after,
    before,
    'The archived app or measurement inputs changed'
  )
  assert.equal(performance.samples.length, 3)
  if (proof.product === 'todos') {
    assert.equal(performance.kind, 'connected-todos-exact3-optimized')
    assert.equal(performance.api, api, 'Measured another Go service')
  } else {
    assert.equal(performance.warmup.count, 100)
    assert.deepEqual(
      performance.samples.map(row => row.count),
      [1000, 1000, 1000]
    )
  }
  return {
    kind: 'mac-archive-performance',
    product: proof.product,
    commit: proof.commit,
    originalBuildId: proof.buildId,
    rollbackFile: hash(serializeReport(proof)),
    verifiedAt,
    ...(compatibility && { compatibility }),
    performance
  }
}

if (import.meta.main) {
  assert.equal(process.platform, 'darwin')
  assert.equal(process.arch, 'arm64')
  const { env } = await import('../native-kit/exact3.mjs')
  const { retained, revision, workspace } =
    await import('./exact3-mac-inputs.mjs')
  const { product, archive, report, reference } = listOptions(
    env,
    process.argv.slice(2)
  )
  const todos = product === 'todos'
  const measureRelease = todos
    ? (await import('../../../apps/todos-native/exact3/connected/release.mjs'))
        .measureTodosRelease
    : (await import('../../../apps/notes-native/exact3/measure-mac.mjs'))
        .measureRelease
  const root = createBuildRoot(product)
  try {
    const inspect = () => {
      const folder = mkdtempSync(join(root, 'inspect-'))
      const verifiedAt = revision(workspace)
      const proof = retained(product, archive, folder, reference?.originalApi)
      const api = todos ? digest(env.TODO_API_BIN) : undefined
      const compatibility =
        reference && openApiCompatibility(proof, reference, api)
      return { folder, proof, verifiedAt, api, compatibility }
    }
    const result = await measureList(inspect, measureRelease)
    writeFileSync(report, serializeReport(result), { flag: 'wx', mode: 0o600 })
    console.log('PASS retained', product, 'measurements', digest(report))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
