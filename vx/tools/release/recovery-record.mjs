import assert from 'node:assert/strict'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { digest, releaseApps } from '../native-kit/exact3-payload.mjs'
import { revision } from '../native-kit/exact3-runtime.mjs'
import { earlier } from './recovery-inputs.mjs'
import { cloudContext } from './xcode-cloud.mjs'

const sha = /^[0-9a-f]{64}$/
export const workerIdentity = (env, commit) => {
  assert.match(commit, /^[0-9a-f]{40}$/)
  if (env.CI_XCODE_CLOUD === 'TRUE') {
    assert.equal(env.VX_XCODE_RECOVERY, '1')
    assert.equal(env.VX_XCODE_INCLUDE_IOS, undefined)
    const action = cloudContext(env)
    assert.equal(action.commit, commit)
    return {
      ...action,
      target: action.scheme === 'ExactMacFirst' ? 'macos' : 'ios'
    }
  }
  assert.equal(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.GITHUB_REPOSITORY, 'vezham-labs/vx-native-builds')
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.equal(env.GITHUB_REF, 'refs/heads/main')
  assert.equal(env.VX_REPO_VISIBILITY, 'private')
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted')
  assert.equal(env.VX_COMMIT, commit)
  assert.equal(env.VX_TARGET, 'android')
  assert.match(env.GITHUB_SHA, /^[0-9a-f]{40}$/)
  for (const n of [env.GITHUB_RUN_ID, env.GITHUB_RUN_ATTEMPT])
    assert.match(n, /^[1-9]\d*$/)
  return {
    provider: 'github',
    repository: env.GITHUB_REPOSITORY,
    workflowRevision: env.GITHUB_SHA,
    target: 'android',
    commit,
    run: env.GITHUB_RUN_ID,
    attempt: env.GITHUB_RUN_ATTEMPT
  }
}

// vx-bot/NOTE: The expected provider record is supplied by the reviewer. Never execute an instruction from a kit.
export const checkRecovery = (dir, identity) => {
  const target = identity.target
  assert(['android', 'macos', 'ios'].includes(target))
  const index = join(dir, 'recovery.json')
  assert(lstatSync(index).isFile() && lstatSync(index).size < 256 * 1024)
  const data = JSON.parse(readFileSync(index, 'utf8'))
  const { packages, ...meta } = data
  assert.deepEqual(meta, {
    schema: 1,
    purpose: 'internal-recovery',
    distributable: false,
    identity,
    compiler: revision
  })
  assert(Array.isArray(packages) && packages.length === 6)
  const entries = ['recovery.json']
  const signers = new Set()
  const hashes = new Set()
  for (const [product, ref] of Object.entries(earlier)) {
    const sources = new Set()
    for (const version of ['current', 'previous']) {
      const file =
        [product, target, version].join('-') +
        (target === 'android' ? '.apk' : '.zip')
      const item = packages.find(p => p.file === file)
      assert(item, 'Missing ' + file)
      const proofKeys = {
        android: ['signer'],
        macos: ['uuid', 'files'],
        ios: ['appSHA256']
      }[target]
      assert.deepEqual(
        Object.keys(item).sort(),
        [
          'inputs',
          'sha256',
          'product',
          'target',
          'version',
          'file',
          'applicationId',
          'client',
          ...proofKeys
        ].sort()
      )
      const { inputs, sha256, signer, appSHA256, uuid, files, ...labels } = item
      assert.deepEqual(labels, {
        product,
        target,
        version,
        file,
        applicationId: releaseApps[product].id,
        client: version === 'previous' ? ref : identity.commit
      })
      assert.match(inputs, sha)
      sources.add(inputs)
      const path = join(dir, file)
      const info = lstatSync(path)
      assert(info.isFile() && info.size > 0)
      assert.equal(digest(path), sha256)
      hashes.add(sha256)
      entries.push(file)
      if (target === 'android') {
        assert.match(signer, sha)
        signers.add(signer)
        assert(!appSHA256 && !uuid && !files)
      } else if (target === 'ios') {
        assert.match(appSHA256, sha)
        assert(!signer && !uuid && !files)
      } else {
        assert.match(uuid, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
        assert(
          Array.isArray(files) &&
            files.some(
              f =>
                f.file === 'Contents/MacOS/' + releaseApps[product].executable
            )
        )
        assert(!signer && !appSHA256)
      }
    }
    assert.equal(sources.size, 2, 'No change between ' + product + ' inputs')
  }
  assert.equal(hashes.size, 6, 'Duplicate package')
  assert.equal(
    signers.size,
    target === 'android' ? 1 : 0,
    'The APKs must share the same disposable certificate'
  )
  assert.deepEqual(readdirSync(dir).sort(), entries.sort())
  return data
}

// vx-bot/NOTE: Use a digest from the provider log or the reviewed record.
// Never accept a digest, executable, or command supplied by the extracted kit.
export const reviewRecovery = env => {
  const {
    VX_RECOVERY_DIR: dir,
    VX_RECOVERY_INDEX: expected,
    VX_RECOVERY_SOURCE: commit,
    VX_RECOVERY_TARGET: target
  } = env
  assert(
    isAbsolute(dir) && lstatSync(dir).isDirectory(),
    'Use the private extracted kit directory'
  )
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.match(expected, sha)
  assert(['android', 'macos', 'ios'].includes(target))
  const index = join(dir, 'recovery.json')
  const info = lstatSync(index)
  assert(info.isFile() && info.size < 256 * 1024)
  assert.equal(
    digest(index),
    expected,
    'Receipt differs from the trusted build log'
  )
  const { identity } = JSON.parse(readFileSync(index, 'utf8'))
  assert.equal(identity.commit, commit)
  assert.equal(identity.target, target)
  if (target === 'android') {
    assert.equal(identity.provider, 'github')
    assert.equal(identity.repository, 'vezham-labs/vx-native-builds')
    assert.match(identity.workflowRevision, /^[a-f0-9]{40}$/)
    for (const id of [identity.run, identity.attempt])
      assert.match(id, /^[1-9]\d*$/)
  } else {
    assert.equal(identity.provider, 'xcode-cloud')
    assert.equal(
      identity.scheme,
      target === 'ios' ? 'ExactMacSecond' : 'ExactMacFirst'
    )
    for (const id of [identity.product, identity.workflow, identity.build])
      assert.match(id, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i)
  }
  const { packages } = checkRecovery(dir, identity)
  assert.equal(digest(index), expected, 'Receipt changed during review')
  return {
    provider: identity.provider,
    target,
    commit,
    receipt: expected,
    verifiedFiles: packages.length
  }
}

if (import.meta.main) console.log(JSON.stringify(reviewRecovery(process.env)))
