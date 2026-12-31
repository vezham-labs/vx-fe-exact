import assert from 'node:assert/strict'

import { pilots } from '../native-kit/cohort.mjs'
import {
  releaseApps as apps,
  hash,
  iosNames
} from '../native-kit/exact3-payload.mjs'
import { revision as pin } from '../native-kit/exact3-runtime.mjs'
import {
  checkBuilds,
  checkFiles,
  checkToolchain,
  readPair,
  runInfo,
  serializeReport
} from './exact3-evidence.mjs'

const sha = /^[0-9a-f]{64}$/
const slots = ['first', 'second']
const products = pilots

const verifyPayload = (product, build) => {
  const { payload, executable, inputs } = build
  assert([iosNames[product], apps[product].executable].includes(executable))
  checkFiles(payload, [
    executable,
    'Info.plist',
    'hello.plan',
    'app.ibc',
    ...(product === 'crm' ? [] : ['ExactModules.json']),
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

const checkJob = (report, commit, slot, env) => {
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.equal(report.commit, commit)
  assert.equal(report.distributable, false)
  assert.deepEqual(report.run, runInfo(env, slot, commit))
  assert.match(report.runner, sha)
}

const checkProduct = (product, record) => {
  for (const value of [record.approval, record.symbols, record.digest])
    assert.match(value, sha)
  const { build } = record
  assert.equal(build.id, apps[product].id)
  assert.match(build.uuid, /^[A-F0-9]{8}(?:-[A-F0-9]{4}){3}-[A-F0-9]{12}$/)
  checkToolchain(build.toolchain)
  assert.equal(build.toolchain.exact, pin)
  assert(
    ['arm64', 'x64'].includes(build.toolchain.hostArch),
    'Unknown iOS compiler architecture'
  )
  assert.match(build.toolchain.deviceSdk, /^[A-Za-z0-9]+$/)
  for (const name of ['source', 'inputs', 'icon', 'privacy', 'plan'])
    assert.match(build.inputs[name], sha)
  verifyPayload(product, build)
  assert.equal(record.digest, hash(JSON.stringify(build)))
}

export const checkIosReport = (report, commit, slot, env) => {
  checkJob(report, commit, slot, env)
  assert.equal(report.kind, 'unsigned-ios-pilots')
  checkIosProducts(report.products)
}

// vx-bot/NOTE: The provider authenticates each action separately. Both use the same archive rules.
export const checkIosProducts = (records, products = pilots) => {
  assert.deepEqual(Object.keys(records).sort(), products.toSorted())
  for (const product of products) {
    const record = records[product]
    assert.deepEqual(Object.keys(record).sort(), [
      'approval',
      'build',
      'digest',
      'symbols'
    ])
    checkProduct(product, record)
  }
  const { todos } = records
  for (const name of products)
    assert.deepEqual(
      records[name].build.toolchain,
      todos.build.toolchain,
      'iOS toolchains differ within one job'
    )
  for (const key of [
    r => r.build.inputs.source,
    r => r.approval,
    r => r.build.uuid
  ]) {
    assert.equal(
      new Set(products.map(name => key(records[name]))).size,
      products.length,
      'Repeated iOS product identity'
    )
  }
}

// vx-bot/NOTE: Historical single-app reports can be replayed offline only.
const checkSavedTodos = (report, commit, slot, env) => {
  checkJob(report, commit, slot, env)
  assert.equal(report.kind, 'unsigned-ios-rehearsal')
  assert.equal(report.products, undefined)
  checkProduct('todos', report)
}

const compareJobs = (commit, pair, env, check) => {
  assert.equal(pair.length, 2)
  const [first, second] = pair
  const expected = env ?? {
    GITHUB_REPOSITORY: first.run.repository,
    GITHUB_RUN_ID: first.run.id,
    GITHUB_RUN_ATTEMPT: first.run.attempt,
    GITHUB_REF: 'refs/heads/timeline',
    GITHUB_SHA: commit
  }
  pair.forEach((report, i) => check(report, commit, slots[i], expected))
  checkBuilds(first, second, true)
  assert.notEqual(
    first.runner,
    second.runner,
    'Expected two independent runners'
  )
}

const match = (product, first, second) => {
  assert.deepEqual(
    first.build,
    second.build,
    product + ' unsigned device payloads or build inputs differ'
  )
  return first.digest
}

export const compareIos = (commit, pair, env) => {
  compareJobs(commit, pair, env, checkIosReport)
  return matchIosProducts(pair[0].products, pair[1].products)
}

export const matchIosProducts = (first, second, products = pilots) =>
  Object.fromEntries(
    products.map(product => [
      product,
      match(product, first[product], second[product])
    ])
  )

export const compareSavedTodos = (commit, pair) => {
  compareJobs(commit, pair, undefined, checkSavedTodos)
  return match('todos', pair[0], pair[1])
}

if (import.meta.main) {
  const [commit, ...paths] = process.argv.slice(2)
  const ci = process.env.GITHUB_ACTIONS === 'true'
  const historical = !ci && paths[0] === '--todos-only'
  if (historical) paths.shift()
  const pair = ci
    ? slots.map(slot => {
        const key = slot.toUpperCase()
        assert.equal(process.env[key + '_STATUS'], 'success')
        return JSON.parse(process.env[key])
      })
    : readPair(paths)
  if (historical) {
    console.log(
      'Historical Todos only',
      commit,
      compareSavedTodos(commit, pair)
    )
  } else {
    const digests = compareIos(commit, pair, ci ? process.env : undefined)
    for (const product of products)
      console.log('Matched unsigned iOS', product, commit, digests[product])
  }
  for (const sample of pair)
    console.log(
      sample.run.slot,
      'report SHA-256',
      hash(serializeReport(sample))
    )
}
