import assert from 'node:assert/strict'

export const certificateKind = method => {
  assert(
    ['development', 'adhoc'].includes(method),
    'Expected development or adhoc'
  )
  return method === 'adhoc' ? 'Apple Distribution' : 'Apple Development'
}
export const validateIdentity = (list, identity, method) => {
  const kind = certificateKind(method)
  assert.match(identity, /^[A-F0-9]{40}$/, 'Choose the certificate SHA-1')
  assert(
    list.split('\n').some(line =>
      line
        .trim()
        .replace(/^\d+\)\s+/, '')
        .startsWith(identity + ' "' + kind + ':')
    ),
    'Use an installed ' + kind + ' identity with its private key'
  )
}

export const profileFor = (
  method,
  profile,
  identity,
  device,
  now = Date.now()
) => {
  certificateKind(method)
  const development = method === 'development'
  assert.match(identity, /^[A-F0-9]{40}$/)
  assert(
    profile.certificates.includes(identity),
    'Profile does not authorize this certificate'
  )
  assert(Date.parse(profile.expires) > now, 'Provisioning profile expired')
  assert(
    !profile.allDevices && !profile.beta,
    'Enterprise and App Store profiles are unsupported'
  )
  assert(
    Array.isArray(profile.devices) &&
      device &&
      profile.devices.includes(device),
    'Include the selected iPhone in the provisioning profile'
  )
  assert(profile.platforms.includes('iOS'), 'An iOS profile is required')
  assert.equal(
    profile.debug,
    development,
    'Profile does not match the requested signing method'
  )
  assert.match(profile.team, /^[A-Z0-9]{10}$/)
  assert.match(profile.prefix, /^[A-Z0-9]{10}$/)
  const identifier = profile.prefix + '.app.vezham.native.go'
  assert.equal(profile.app, identifier, 'Use an explicit Native Go profile')
  assert.equal(profile.teamEntitlement, profile.team)
  return {
    'application-identifier': identifier,
    'com.apple.developer.team-identifier': profile.team,
    'get-task-allow': development
  }
}
export const deviceProfile = (...args) => profileFor('development', ...args)
export const deviceBuild = (build, commit) => {
  assert.match(commit, /^[0-9a-f]{40}$/)
  assert.equal(build.commit, commit)
  assert.equal(build.bundle, 'app.vezham.native.go')
  assert.equal(build.platform, 'ios')
  assert.equal(build.target, 'aarch64-apple-ios')
  assert.equal(
    build.requiresPrivateSigning ?? build.requiresDevelopmentSigning,
    true
  )
}
