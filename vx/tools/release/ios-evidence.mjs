import assert from 'node:assert/strict'

import {
  checkBuilds,
  checkFiles,
  checkToolchain,
  readPair,
  runInfo,
  serializeReport
} from './exact3-evidence.mjs'
import { apps, hash } from './exact3-payload.mjs'

const sha = /^[0-9a-f]{64}$/
const slots = ['first', 'second']
const pin = 'c4ad19469dad4a860ec2389223e894a86c683187'

const verifyPayload = build => {
  const { payload, executable, inputs } = build
  assert(['Connected Todos', apps.todos.executable].includes(executable))
  checkFiles(payload, [
    executable,
    'Info.plist',
    'hello.plan',
    'app.ibc',
    'ExactModules.json',
    'PrivacyInfo.xcprivacy',
    'Assets.car'
  ])
  const files = new Map(payload.map(row => [row.file, row]))
  assert(files.get(executable).mode & 0o111)
  assert.match(build.linkedPlan, sha)
  assert.equal(files.get('hello.plan').sha256, build.linkedPlan)
  assert.equal(files.get('PrivacyInfo.xcprivacy').sha256, inputs.privacy)
  for (const name of files.keys()) {
    assert(
      !name.startsWith('/') &&
        !/^(?:_CodeSignature\/|embedded\.mobileprovision$)/.test(name)
    )
  }
}

export const checkIosReport = (report, commit, slot, env) => {
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.equal(report.commit, commit)
  assert.equal(report.kind, 'unsigned-ios-rehearsal')
  assert.equal(report.distributable, false)
  assert.deepEqual(report.run, runInfo(env, slot, commit))
  for (const value of [
    report.runner,
    report.approval,
    report.symbols,
    report.digest
  ])
    assert.match(value, sha)
  const { build } = report
  assert.equal(build.id, apps.todos.id)
  assert.match(build.uuid, /^[A-F0-9]{8}(?:-[A-F0-9]{4}){3}-[A-F0-9]{12}$/)
  checkToolchain(build.toolchain)
  assert.equal(build.toolchain.exact, pin)
  assert.match(build.toolchain.deviceSdk, /^[A-Za-z0-9]+$/)
  for (const name of ['source', 'inputs', 'icon', 'privacy', 'plan'])
    assert.match(build.inputs[name], sha)
  verifyPayload(build)
  assert.equal(report.digest, hash(JSON.stringify(build)))
}

export const compareIos = (commit, pair, env) => {
  assert.equal(pair.length, 2)
  const [first, second] = pair
  const expected = env ?? {
    GITHUB_REPOSITORY: first.run.repository,
    GITHUB_RUN_ID: first.run.id,
    GITHUB_RUN_ATTEMPT: first.run.attempt,
    GITHUB_REF: 'refs/heads/timeline',
    GITHUB_SHA: commit
  }
  pair.forEach((report, i) =>
    checkIosReport(report, commit, slots[i], expected)
  )
  checkBuilds(first, second, true)
  assert.notEqual(
    first.runner,
    second.runner,
    'Expected two independent runners'
  )
  assert.deepEqual(
    first.build,
    second.build,
    'Unsigned device payloads or build inputs differ'
  )
  return first.digest
}

if (import.meta.main) {
  const [commit, ...paths] = process.argv.slice(2)
  const ci = process.env.GITHUB_ACTIONS === 'true'
  const pair = ci
    ? slots.map(slot => {
        const key = slot.toUpperCase()
        assert.equal(process.env[key + '_STATUS'], 'success')
        return JSON.parse(process.env[key])
      })
    : readPair(paths)
  const digest = compareIos(commit, pair, ci ? process.env : undefined)
  console.log('Matched two unsigned Todos iOS rehearsals', commit, digest)
  for (const sample of pair)
    console.log(
      sample.run.slot,
      'report SHA-256',
      hash(serializeReport(sample))
    )
}
