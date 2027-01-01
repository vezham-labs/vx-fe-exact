import assert from 'node:assert/strict'
import { join } from 'node:path'

import { apps } from './exact3-payload.mjs'

export const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const schemes = Object.freeze(['ExactMacFirst', 'ExactMacSecond'])

// vx-bot/NOTE: Keep Apple action receipts separate from GitHub runner identities.
export const includeIos = env => {
  assert(
    [undefined, '1'].includes(env.VX_XCODE_INCLUDE_IOS),
    'Set VX_XCODE_INCLUDE_IOS=1 or leave it unset'
  )
  return env.VX_XCODE_INCLUDE_IOS === '1'
}

export const cloudContext = env => {
  if (env.VX_XCODE_NATIVE_GO !== undefined) {
    assert.equal(env.VX_XCODE_NATIVE_GO, '1')
    assert.equal(env.CI_BRANCH, 'timeline')
    assert.equal(env.VX_XCODE_RECOVERY, undefined)
    assert.equal(env.VX_XCODE_INCLUDE_IOS, undefined)
  }
  includeIos(env)
  assert.notEqual(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.CI_XCODE_CLOUD, 'TRUE')
  assert.equal(env.CI_START_CONDITION, 'manual')
  assert.equal(env.CI_PRODUCT_PLATFORM, 'macOS')
  assert.equal(env.CI_PRODUCT, 'ConnectedTodos')
  assert.match(env.CI_PRODUCT_ID, uuid)
  assert.equal(
    env.CI_PROJECT_FILE_PATH,
    join(
      env.CI_PRIMARY_REPOSITORY_PATH,
      'vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj'
    )
  )
  if (env.CI_BUNDLE_ID !== undefined)
    assert.equal(env.CI_BUNDLE_ID, apps.todos.id)
  assert.equal(env.CI_XCODEBUILD_ACTION, 'build')
  assert(schemes.includes(env.CI_XCODE_SCHEME))
  assert.match(env.CI_BUILD_ID, uuid)
  assert.match(env.CI_WORKFLOW_ID, uuid)
  assert.match(env.CI_COMMIT, /^[a-f0-9]{40}$/)
  assert.equal(env.CI_COMMIT, env.VX_REVIEWED_COMMIT)
  return {
    provider: 'xcode-cloud',
    product: env.CI_PRODUCT_ID.toLowerCase(),
    workflow: env.CI_WORKFLOW_ID,
    build: env.CI_BUILD_ID,
    scheme: env.CI_XCODE_SCHEME,
    commit: env.CI_COMMIT
  }
}
