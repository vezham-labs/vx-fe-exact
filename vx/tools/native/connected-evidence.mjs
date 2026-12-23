import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { checkMetadata } from './connected-kit.mjs'
import { exact, port } from './connected-mobile.mjs'
import { scenarios } from './connected-scenarios.mjs'

const models = {
  iphone: ['iPhone 17 Pro', 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'],
  ipad: [
    'iPad Pro 11-inch (M5)',
    'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  ],
  duo: ['Vezham Native Go Duo', 'com.apple.CoreSimulator.SimRuntime.iOS-27-3'],
  android: ['Medium_Phone_API_36.1', /^Android .+ API (?:3[1-9]|[4-9]\d)$/]
}
const sha256 = /^[0-9a-f]{64}$/
const products = ['todos', 'reminders']
const positive = n => Number.isFinite(n) && n > 0
const size = ({ width, height }) =>
  assert(positive(width) && positive(height), 'Invalid viewport')
const fold = poses => {
  assert.deepEqual(
    poses.map(p => p.requested),
    [0, 130, 180, 0]
  )
  for (const pose of poses) {
    const bent = pose.requested === 130
    size(pose)
    assert(Number.isFinite(pose.angle))
    assert(
      bent
        ? pose.angle > 1 && pose.angle < 179
        : Math.abs(pose.angle - pose.requested) < 1
    )
    assert.equal(pose.segments, bent ? 2 : 1)
    assert.equal(pose.posture, bent ? 'folded' : 'continuous')
    assert.equal(pose.draftRetained, true)
    assert.equal(pose.actionEnabled, true)
  }
  assert.equal(poses[0].width, poses[3].width)
  assert(poses[2].width > poses[0].width)
}

// vx-bot/NOTE: Compare against the local collector's trusted plan, never the copy returned with the reports.
export const verifyMatrix = (plan, reports, { run, commit }) => {
  const { attempt, service, builds } = plan
  assert.match(run, /^[1-9]\d*$/)
  assert.match(commit, /^[0-9a-f]{40}$/)
  assert.match(attempt, /^[1-9]\d*$/)
  assert.match(service, sha256)
  const common = { run, commit, attempt, service, exact }
  for (const [key, value] of Object.entries({ ...common, port }))
    assert.equal(plan[key], value, 'Unexpected plan ' + key)
  assert.equal(builds.length, 4)
  assert.equal(new Set(builds.map(build => build.artifact)).size, 4)
  const installedIOS = new Map()
  let checks = 0,
    launches = 0
  for (const [family, [model, runtime]] of Object.entries(models)) {
    const report = reports[family]
    assert(report, 'Missing ' + family + ' report')
    for (const [key, value] of Object.entries({
      ...common,
      family,
      model,
      shutdown: true
    }))
      assert.equal(report[key], value, family + ' ' + key)
    if (family === 'android') assert.match(report.runtime, runtime)
    else assert.equal(report.runtime, runtime)
    assert.equal(new Date(report.completed).toISOString(), report.completed)
    assert.deepEqual(
      report.products.map(r => r.product),
      products
    )
    const platform = family === 'android' ? 'android' : 'ios'
    for (const row of report.products) {
      const {
        product,
        installed,
        launches: pids,
        checks: results,
        viewport,
        poses,
        ...metadata
      } = row
      const build = builds.find(
        b => b.product === product && b.platform === platform
      )
      assert(build, 'Missing build for ' + platform + ' ' + product)
      const { artifact, digest, ...staged } = build
      assert(Number.isSafeInteger(artifact) && artifact > 0)
      assert.match(digest, /^sha256:[a-f0-9]{64}$/)
      checkMetadata({ product, platform, run, commit, attempt }, staged)
      assert.deepEqual({ product, ...metadata }, build)
      assert.match(installed, sha256)
      if (platform === 'android') assert.equal(installed, build.sha256)
      else if (installedIOS.has(product))
        assert.equal(installed, installedIOS.get(product))
      else installedIOS.set(product, installed)
      assert.deepEqual(
        results,
        Object.values(scenarios[product]),
        family + ' ' + product + ' checks'
      )
      assert.equal(pids.length, product === 'todos' ? 4 : 5)
      assert(pids.every(n => Number.isSafeInteger(n) && n > 0))
      assert.equal(new Set(pids).size, pids.length)
      size(viewport)
      if (family === 'duo') fold(poses)
      else assert.equal(poses, undefined)
      checks += results.length
      launches += pids.length
    }
  }
  return { ...common, checks, launches }
}
const read = path => {
  const stat = lstatSync(path)
  assert(
    stat.isFile() && stat.size <= 262144,
    'Expected a regular evidence file'
  )
  const bytes = readFileSync(path)
  return {
    value: JSON.parse(bytes),
    hash: createHash('sha256').update(bytes).digest('hex')
  }
}
export const verifyReports = ({
  VX_CONNECTED_PLAN: path,
  VX_CONNECTED_REPORTS: dir,
  VX_CONNECTED_RUN: run,
  VX_CONNECTED_COMMIT: commit
}) => {
  assert(
    isAbsolute(path ?? '') && isAbsolute(dir ?? ''),
    'Set absolute VX_CONNECTED_PLAN and VX_CONNECTED_REPORTS paths'
  )
  const plan = read(path)
  const reports = {},
    hashes = {}
  for (const family of Object.keys(models)) {
    const file = read(join(dir, family + '-passed.json'))
    reports[family] = file.value
    hashes[family] = file.hash
  }
  const verified = verifyMatrix(plan.value, reports, { run, commit })
  const output = join(dir, 'verified.json')
  writeFileSync(
    output,
    JSON.stringify({ ...verified, plan: plan.hash, reports: hashes }, null, 2) +
      '\n',
    { flag: 'wx', mode: 0o600 }
  )
  return verified
}
if (import.meta.main)
  console.log('Verified connected simulator matrix', verifyReports(process.env))
