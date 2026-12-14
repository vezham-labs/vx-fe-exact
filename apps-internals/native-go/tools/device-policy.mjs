import assert from 'node:assert/strict'

export const deviceProfile = (profile, identity, device, now = Date.now()) => {
  const name = 'app.vezham.native.go'
  assert.match(
    identity,
    /^[A-F0-9]{40}$/,
    'Choose an Apple Development certificate SHA-1'
  )
  assert(
    profile.certificates.includes(identity),
    'Profile does not authorize this certificate'
  )
  assert(Date.parse(profile.expires) > now, 'Development profile expired')
  assert(
    profile.devices.includes(device),
    'Register this device in the development profile'
  )
  assert(
    profile.platforms.includes('iOS'),
    'An iOS development profile is required'
  )
  assert.equal(profile.debug, true, 'Distribution profiles are unsupported')
  assert.match(profile.team, /^[A-Z0-9]{10}$/)
  assert.match(profile.prefix, /^[A-Z0-9]{10}$/)
  const identifier = profile.prefix + '.' + name
  assert.equal(
    profile.app,
    identifier,
    'Use an explicit Native Go development profile'
  )
  assert.equal(profile.teamEntitlement, profile.team)
  return {
    'application-identifier': identifier,
    'com.apple.developer.team-identifier': profile.team,
    'get-task-allow': true
  }
}

export const deviceBuild = (build, commit) => {
  assert.match(commit, /^[0-9a-f]{40}$/)
  assert.equal(build.commit, commit)
  assert.equal(build.bundle, 'app.vezham.native.go')
  assert.equal(build.platform, 'ios')
  assert.equal(build.target, 'aarch64-apple-ios')
  assert.equal(build.requiresDevelopmentSigning, true)
}
