import assert from 'node:assert/strict'
import { test } from 'node:test'

import { verifyCandidate } from './rc-builds.mjs'

const commit = '1'.repeat(40)
const env = {
  VX_RELEASE_COMMIT: commit,
  VX_RC_QA: '10.1',
  VX_RC_WEB: '11.2',
  VX_RC_ANDROID: '12.1',
  VX_RC_MACOS: '13.1',
  VX_RC_IOS: '14.1',
  VX_RC_APPLE: 'github'
}
const repo = { full_name: 'vezham-labs/vx-fe-exact' }
const lookup = () => ({
  id: 10,
  run_attempt: 1,
  repository: repo,
  head_repository: repo,
  head_branch: 'timeline',
  head_sha: commit,
  path: '.github/workflows/qa.yml',
  status: 'completed',
  conclusion: 'success'
})
const native = { todos: 'a'.repeat(64), notes: 'b'.repeat(64) }
const collect = job => ({
  summary: {
    ...job,
    digests: job.platform === 'web' ? { web: 'c'.repeat(64) } : native
  }
})
const cloud = () => ({
  provider: 'xcode-cloud',
  commit,
  build: 'test',
  digests: native,
  iosDigests: native
})

test('four independent workflows must pass on one revision', () => {
  const result = verifyCandidate(env, { lookup, collect })
  assert.equal(result.receipts.length, 4)
  assert.equal(result.summary.builds.web.attempt, '2')
  for (const change of [
    { VX_RC_IOS: undefined },
    { VX_RC_MACOS: '11.1' },
    { VX_RC_QA: '10.2' },
    { VX_RC_ANDROID: '12.1/other' }
  ])
    assert.throws(() =>
      verifyCandidate({ ...env, ...change }, { lookup, collect })
    )
  for (const change of [
    { head_sha: 'a'.repeat(40) },
    { conclusion: 'failure' },
    { head_branch: 'next' },
    { path: '.github/workflows/other.yml' }
  ])
    assert.throws(() =>
      verifyCandidate(env, {
        lookup: () => ({ ...lookup(), ...change }),
        collect
      })
    )
  for (const change of [
    { commit: 'b'.repeat(40) },
    { digests: { todos: native.todos } },
    { attempt: '99' }
  ])
    assert.throws(() =>
      verifyCandidate(env, {
        lookup,
        collect: job => ({ summary: { ...collect(job).summary, ...change } })
      })
    )
})

test('an Apple pair must be complete, exclusive and bound to the same commit', () => {
  const options = {
    ...env,
    VX_RC_APPLE: 'xcode-cloud',
    VX_RC_MACOS: undefined,
    VX_RC_IOS: undefined
  }
  const result = verifyCandidate(options, { lookup, collect, cloud })
  assert.equal(result.receipts.length, 2)
  assert.equal(result.summary.builds.ios.provider, 'xcode-cloud')
  assert.throws(() =>
    verifyCandidate(
      { ...options, VX_RC_IOS: '13.1' },
      { lookup, collect, cloud }
    )
  )
  for (const change of [
    { commit: '2'.repeat(40) },
    { iosDigests: undefined },
    { digests: { ...native, notes: 'invalid' } }
  ])
    assert.throws(() =>
      verifyCandidate(options, {
        lookup,
        collect,
        cloud: () => ({ ...cloud(), ...change })
      })
    )
})

test('stable qualification requires all three native identities from Android and both Apple platforms', () => {
  const options = {
    ...env,
    VX_STABLE_COHORT: '1',
    VX_RC_APPLE: 'xcode-cloud',
    VX_RC_MACOS: undefined,
    VX_RC_IOS: undefined
  }
  const three = { ...native, crm: 'd'.repeat(64) }
  const providers = {
    lookup,
    collect(job) {
      if (job.platform === 'web') return collect(job)
      assert.equal(job.stable, '1')
      return { summary: { ...job, digests: three } }
    },
    cloud: () => ({ ...cloud(), digests: three, iosDigests: three })
  }
  const result = verifyCandidate(options, providers)
  for (const name of ['ios', 'macos', 'android'])
    assert.deepEqual(result.summary.builds[name].digests, three)
  assert.throws(
    () => verifyCandidate({ ...env, VX_STABLE_COHORT: '1' }, providers),
    /Xcode Cloud/
  )
  assert.throws(() => verifyCandidate(options, { ...providers, collect }))
  for (const field of ['digests', 'iosDigests'])
    assert.throws(() =>
      verifyCandidate(options, {
        ...providers,
        cloud: () => ({ ...providers.cloud(), [field]: native })
      })
    )
})
