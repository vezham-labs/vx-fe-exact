import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { verifyMatrix, verifyReports } from './connected-evidence.mjs'
import { exact, inputs, port } from './connected-mobile.mjs'
import { scenarios } from './connected-scenarios.mjs'

const ref = { run: '100', commit: 'a'.repeat(40) }
const common = { ...ref, attempt: '1', service: 'b'.repeat(64), exact }
const targets = {
  iphone: ['iPhone 17 Pro', 'com.apple.CoreSimulator.SimRuntime.iOS-26-3'],
  ipad: [
    'iPad Pro 11-inch (M5)',
    'com.apple.CoreSimulator.SimRuntime.iOS-26-3'
  ],
  duo: ['Vezham Native Go Duo', 'com.apple.CoreSimulator.SimRuntime.iOS-27-3'],
  android: ['Medium_Phone_API_36.1', 'Android 16 API 36']
}
const sample = () => {
  const builds = []
  for (const platform of ['ios', 'android'])
    for (const product of ['todos', 'reminders']) {
      const { sourceHash, bundle } = inputs(product, platform)
      const artifact = builds.length + 1
      const sha256 = String(artifact).repeat(64)
      builds.push({
        ...ref,
        attempt: '1',
        exact,
        port,
        product,
        platform,
        sourceHash,
        bundle,
        file: product + (platform === 'ios' ? '.zip' : '.apk'),
        artifact,
        sha256,
        digest: 'sha256:' + sha256
      })
    }
  const reports = {}
  for (const [family, [model, runtime]] of Object.entries(targets)) {
    const platform = family === 'android' ? 'android' : 'ios'
    const products = builds
      .filter(b => b.platform === platform)
      .map(build => ({
        ...build,
        installed:
          platform === 'ios'
            ? (build.product === 'todos' ? 'c' : 'd').repeat(64)
            : build.sha256,
        launches:
          build.product === 'todos'
            ? [11, 12, 13, 14, 15]
            : [21, 22, 23, 24, 25],
        checks: Object.values(scenarios[build.product]),
        viewport: { width: 380, height: 700 },
        ...(family === 'duo'
          ? {
              poses: [0, 130, 180, 0].map(angle => ({
                requested: angle,
                angle,
                posture: angle === 130 ? 'folded' : 'continuous',
                segments: angle === 130 ? 2 : 1,
                width: angle === 0 ? 380 : 860,
                height: 400,
                actionEnabled: true,
                draftRetained: true
              }))
            }
          : {})
      }))
    reports[family] = {
      ...common,
      family,
      model,
      runtime,
      shutdown: true,
      completed: '2026-12-17T00:01:00.000Z',
      products
    }
  }
  return { plan: { ...common, port, builds }, reports }
}
test('requires the complete current set of checks, builds and device reports', () => {
  const { plan, reports } = sample()
  assert.deepEqual(verifyMatrix(plan, reports, ref), {
    ...common,
    checks: 56,
    launches: 40
  })
  for (const mutate of [
    p => p.builds.pop(),
    p => (p.builds[0].sourceHash = 'e'.repeat(64)),
    p => (p.builds[1].artifact = p.builds[0].artifact),
    p => (p.commit = 'f'.repeat(40))
  ]) {
    const copy = structuredClone(plan)
    mutate(copy)
    assert.throws(() => verifyMatrix(copy, reports, ref))
  }
  for (const mutate of [
    r => delete r.ipad,
    r => (r.iphone.attempt = '2'),
    r => r.iphone.products[0].checks.splice(5),
    r => r.ipad.products[0].checks.fill('PASS unrelated'),
    r => (r.duo.products[1].poses[1].draftRetained = false),
    r => (r.duo.products[0].poses[2].width = 380),
    r => (r.android.products[0].installed = 'a'.repeat(64)),
    r => (r.iphone.products[1].installed = 'f'.repeat(64)),
    r => r.ipad.products[0].launches.fill(1),
    r => r.iphone.products[0].launches.pop(),
    r => r.android.products[0].checks.splice(3, 1),
    r => (r.android.shutdown = false),
    r => r.ipad.products.reverse()
  ]) {
    const copy = structuredClone(reports)
    mutate(copy)
    assert.throws(() => verifyMatrix(plan, copy, ref))
  }
})
test('writes an exclusive summary only for a complete set of reports', t => {
  const { plan, reports } = sample()
  const dir = mkdtempSync(join(tmpdir(), 'vx-matrix-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'plan.json')
  const options = {
    VX_CONNECTED_PLAN: path,
    VX_CONNECTED_REPORTS: dir,
    VX_CONNECTED_RUN: ref.run,
    VX_CONNECTED_COMMIT: ref.commit
  }
  writeFileSync(path, JSON.stringify(plan))
  assert.throws(() => verifyReports(options), /ENOENT/)
  for (const [family, value] of Object.entries(reports))
    writeFileSync(join(dir, family + '-passed.json'), JSON.stringify(value))
  verifyReports(options)
  const summary = JSON.parse(readFileSync(join(dir, 'verified.json')))
  assert.equal(summary.checks, 56)
  assert.match(summary.plan, /^[a-f0-9]{64}$/)
  assert.deepEqual(Object.keys(summary.reports), Object.keys(targets))
  assert.throws(() => verifyReports(options), /EEXIST/)
})
