import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'

import {
  buildAdapter,
  buildPlan,
  indexPath,
  platforms,
  productDefinition,
  registry,
  releaseRecord,
  resolveProduct
} from '../../../vx/tools/native-kit/registry.mjs'

const root = resolve(import.meta.dirname, '../../..')
const read = file => JSON.parse(readFileSync(join(root, file), 'utf8'))
const temp = t => {
  const path = mkdtempSync(join(realpathSync(tmpdir()), 'vx-registry-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}
const put = (dir, file, json) => {
  const path = join(dir, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(json))
}
test('discover 60 grouped products with no workflow or shared code change', t => {
  const dir = temp(t)
  for (const app of ['todos', 'notes']) {
    const path = 'apps/' + app + '-native/'
    for (const file of [
      'vezham.json',
      'exact3/' + (app === 'todos' ? 'connected/' : '') + 'app.json'
    ])
      put(dir, path + file, read(path + file))
  }
  const locations = []
  for (let i = 0; i < 60; i++) {
    const key = 'client-' + i
    locations.push({ key, category: 'internal', directory: 'lab/cohort' })
    const path = 'apps-internals/lab/cohort/' + key + '-native/'
    const manifest = read('apps/crm-native/vezham.json')
    const config = read('apps/crm-native/exact3/app.json')
    manifest.name = key
    manifest.shared = '@vx/' + key
    manifest.applicationId = config.app.id = 'app.vezham.' + key
    manifest.androidApplicationId = config.host.android.applicationId =
      'app.vezham.client_' + i
    put(dir, path + 'exact3/app.json', config)
    put(dir, path + 'vezham.json', manifest)
  }
  put(dir, indexPath, locations)
  const rows = registry(dir)
  assert.equal(buildPlan(rows).include.length, 248)
  assert.equal(buildPlan(rows, { platform: 'macos' }).include.length, 62)
  const jobs = buildPlan(rows, { product: 'client-57' }).include
  assert.deepEqual(
    jobs.map(j => j.target),
    ['check-web', 'check-native', 'check-ios', 'check-android']
  )
  assert.equal(jobs[3].applicationId, 'app.vezham.client_57')
  assert.equal(jobs[2].applicationId, 'app.vezham.client-57')
  assert.throws(() => buildPlan(rows, { product: 'client-61' }))
  assert.throws(() => buildPlan(rows, { platform: 'linux' }))
  assert.throws(() => resolveProduct(dir, 'constructor'))
  assert.throws(
    () => buildPlan([...rows, rows[3]], { product: 'notes' }),
    /Duplicate/
  )
})
test('release metadata binds both approval and rollback to a complete set of platform identities', t => {
  const dir = temp(t)
  const source = read('apps/crm-native/vezham.json')
  put(dir, 'exact3/app.json', read('apps/crm-native/exact3/app.json'))
  const record = digit => ({
    commit: digit.repeat(40),
    artifacts: Object.fromEntries(
      platforms.map(target => [
        target,
        { id: source.applicationId, sha256: digit.repeat(64) }
      ])
    )
  })
  const check = value => {
    put(dir, 'vezham.json', value)
    return productDefinition(dir, 'crm')
  }
  const candidate = {
    ...source,
    release: {
      channel: 'candidate',
      approved: record('a'),
      rollback: record('b')
    }
  }
  assert.deepEqual(releaseRecord(check(candidate)).approved, record('a'))
  for (const delta of [
    { owner: ' ' },
    { sdk: { min: 4, max: 5 } },
    { sdk: { min: 1, max: 2 } },
    { sdk: { min: 3, max: '3' } },
    { grants: ['auth.redirect'] },
    { capabilities: ['network'] },
    { preview: 'adapter' },
    { adapter: 'workspace' },
    { token: 'redacted' }
  ])
    assert.throws(() => check({ ...source, ...delta }))
  for (const delta of [
    { channel: 'public' },
    { approved: null },
    { rollback: null },
    { rollback: record('a') },
    { approved: record('0') },
    { approved: { ...record('a'), artifacts: {} } }
  ]) {
    assert.throws(() =>
      check({ ...candidate, release: { ...candidate.release, ...delta } })
    )
  }
  candidate.release.rollback.artifacts.ios.id = 'app.vezham.other'
  assert.throws(() => check(candidate), /identity/)
})
test('preview, lab and deployment adapters cannot inherit one another’s privileges', () => {
  for (const row of registry(root)) {
    for (const platform of platforms) {
      const preview = buildAdapter(row, platform, 'preview')
      assert.deepEqual(preview.capabilities, [])
      assert.deepEqual(preview.grants, [])
      assert.equal(preview.identity, 'none')
      assert.equal(preview.storage, 'memory')
      assert.equal(preview.transport, 'none')
      const lab = buildAdapter(row, platform)
      assert.deepEqual(lab.grants, [])
      if (row.name !== 'todos' || platform === 'web')
        assert.throws(() => buildAdapter(row, platform, 'deployment'))
      else {
        assert.equal(lab.transport, 'loopback')
        const adapter = buildAdapter(row, platform, 'deployment')
        assert.equal(adapter.identity, 'oidc')
        assert.equal(adapter.transport, 'https')
        assert.deepEqual(
          adapter.grants,
          platform === 'android' ? [] : ['auth.redirect']
        )
      }
    }
  }
})
