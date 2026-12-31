import assert from 'node:assert/strict'
import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

import { appleInfo } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { apps } from '../native-kit/exact3-payload.mjs'

const id = apps.todos.id

export const readPublicConfig = path => {
  assert(
    path && isAbsolute(path) && lstatSync(path).isFile(),
    'Set VX_TODOS_APPLE_CONFIG to an absolute public settings JSON file'
  )
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    appleInfo(value)
    return value
  } catch {
    throw new Error(
      'Expected public issuer, origin, client and App ID prefix only'
    )
  }
}

// vx-bot/NOTE: The pinned CLI returns verdict pass and exit code zero for a blocked release plan.
export const verifyApplePlan = (plan, settings, target, release) =>
  verifyLink(plan, target, release, apps.todos.provider, appleInfo(settings))

export const verifyNotesDevicePlan = plan =>
  verifyLink(plan, 'ios', false, apps.notes.provider, {})

const verifyLink = (plan, target, release, provider, info) => {
  assert(['ios', 'macos'].includes(target))
  assert.equal(plan.target, target)
  assert.equal(plan.profile, 'direct')
  assert.equal(plan.build_mode, 'local-xcode')
  assert.deepEqual(plan.info_plist, info)
  assert.equal(plan.release, release)
  assert.equal(plan.flavor, release ? 'release' : 'development')
  assert(
    !plan.blockers?.length && plan.state !== 'blocked',
    'Exact blocked ' + target + ' packaging. ' + (plan.blockers ?? []).join(' ')
  )
  if (target === 'ios') {
    assert.equal(plan.sdk, 'device')
    assert.equal(
      plan.module_link,
      true,
      'This application requires its Swift provider'
    )
    assert.equal(plan.host?.target, 'aarch64-apple-ios')
    assert.deepEqual(plan.grants, ['module.' + provider])
    assert.match(plan.plan_digest, /^[0-9a-f]{64}$/)
  } else {
    assert.equal(plan.state, 'prepared')
    assert.deepEqual(plan.blockers, [])
  }
}

export const verifyAppleInfo = (info, settings, target) => {
  assert(['macos', 'ios'].includes(target))
  if (target === 'ios') {
    assert.equal(info.DTPlatformName, 'iphoneos')
    assert.deepEqual(info.UIDeviceFamily, [1, 2])
  }
  assert.equal(info.CFBundleIdentifier, id)
  if (target === 'macos')
    assert.equal(info.CFBundleExecutable, apps.todos.executable)
  else
    assert(
      ['Connected Todos', apps.todos.executable].includes(
        info.CFBundleExecutable
      )
    )
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(info).filter(([key]) => key.startsWith('Vx'))
    ),
    appleInfo(settings)
  )
  assert.deepEqual(
    info.CFBundleURLTypes?.map(type => type.CFBundleURLSchemes),
    [[id]]
  )
  assert.equal(
    info.NSAppTransportSecurity?.NSAllowsArbitraryLoads ?? false,
    false
  )
  assert.equal(info.NSAppTransportSecurity?.NSExceptionDomains, undefined)
}

// vx-bot/NOTE: These checks apply to the entitlements in the signed executable, never to requested settings from the manifest.
export const verifyAppleAccess = (entitlements, settings, target) => {
  assert(['ios', 'macos'].includes(target))
  const identifier = appleInfo(settings).VxKeychainGroup
  const mac = target === 'macos'
  assert.equal(
    entitlements[
      mac ? 'com.apple.application-identifier' : 'application-identifier'
    ],
    identifier
  )
  assert.deepEqual(entitlements['keychain-access-groups'], [identifier])
  for (const key of ['get-task-allow', 'com.apple.security.get-task-allow']) {
    assert.equal(entitlements[key] ?? false, false)
  }
  if (mac) {
    assert.equal(entitlements['com.apple.security.app-sandbox'], true)
    assert.equal(entitlements['com.apple.security.network.client'], true)
  }
}
