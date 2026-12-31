import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'

import { hash } from '../native-kit/exact3-payload.mjs'
import { readPair, runInfo, serializeReport } from './exact3-evidence.mjs'
import { webProducts, webProofDigest } from './pilot-sample.mjs'

export const slots = ['first', 'second']
const sha = /^[0-9a-f]{64}$/
const id =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const dependencies = [
  'installed',
  'lock',
  ...webProducts.flatMap(name => [name + 'Config', name + 'Manifest']),
  'rootManifest',
  'workspace',
  'proManifest',
  'proDist'
]

export const verifyWeb = (report, commit, slot) => {
  assert(slots.includes(slot))
  assert.equal(report.slot, slot, 'Unexpected build slot')
  assert.equal(report.platform, 'web')
  assert.equal(report.commit, commit)
  assert.match(report.buildId, id)
  const deps = report.dependencies
  assert.deepEqual(
    Object.keys(deps).sort(),
    [...dependencies, 'node', 'pnpm', 'host'].sort()
  )
  for (const field of dependencies) assert.match(deps[field], sha, field)
  assert.match(deps.node, /^v24\.\d+\.\d+$/)
  assert.match(deps.pnpm, /^pnpm@\d+\.\d+\.\d+$/)
  assert.match(deps.host, /^(darwin|linux)-(arm64|x64)$/)
  assert.equal(
    report.digest,
    webProofDigest(report),
    'Invalid web payload digest'
  )
  for (const product of webProducts)
    assert.match(report.products[product].raw, sha)
}

// vx-bot/NOTE: The digest covers comparable inputs. Check invocation and attempt separately, even for a byte-identical pair.
export const compareWeb = (commit, first, second, env) => {
  const reports = [first, second]
  let source = env
  if (!source && (first.run || second.run)) {
    assert(first.run && second.run, 'Cannot mix hosted and local builds')
    source = {
      GITHUB_REPOSITORY: first.run.repository,
      GITHUB_REF: 'refs/heads/timeline',
      GITHUB_SHA: commit,
      GITHUB_RUN_ID: first.run.id,
      GITHUB_RUN_ATTEMPT: first.run.attempt
    }
  }
  for (const [index, report] of reports.entries()) {
    const slot = slots[index]
    verifyWeb(report, commit, slot)
    if (source)
      assert.deepEqual(
        report.run,
        runInfo(source, slot, commit),
        'Wrong web build run, attempt or slot'
      )
  }
  assert.notEqual(
    first.buildId,
    second.buildId,
    'Expected independent web builds'
  )
  assert.deepEqual(
    first.dependencies,
    second.dependencies,
    'Web build inputs differ'
  )
  assert.equal(first.digest, second.digest, 'Normalized web payloads differ')
  return first.digest
}

if (import.meta.main) {
  const [commit, ...files] = process.argv.slice(2)
  const hosted = process.env.GITHUB_ACTIONS === 'true'
  const pair = hosted
    ? slots.map(slot => {
        const key = slot.toUpperCase()
        assert.equal(process.env[key + '_STATUS'], 'success')
        const report = JSON.parse(process.env[key + '_REPORT'])
        assert.equal(report.digest, process.env[key + '_DIGEST'])
        return report
      })
    : readPair(files)
  const digest = compareWeb(
    commit,
    pair[0],
    pair[1],
    hosted ? process.env : undefined
  )
  const lines = [
    'Matched web builds for Todos, Notes and CRM at ' + commit,
    'Normalized build SHA-256 ' + digest
  ]
  for (const report of pair)
    lines.push(
      report.slot +
        ' report SHA-256 ' +
        hash(serializeReport(report)) +
        ' (build ' +
        report.buildId +
        ')'
    )
  const text = lines.join('\n\n') + '\n'
  console.log(text)
  if (hosted) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
}
