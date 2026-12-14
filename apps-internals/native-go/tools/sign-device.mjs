import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'

import {
  certificateKind,
  deviceBuild,
  profileFor,
  validateIdentity
} from './device-policy.mjs'
import { checkArchive, exportIPA, noLinks } from './ipa.mjs'
import { hash, json } from './previews.mjs'

assert(!process.env.GITHUB_ACTIONS, 'Run on a private signing Mac')
const method = process.argv[2] ?? 'development'
certificateKind(method)
assert.equal(process.platform, 'darwin')
process.umask(0o077)
const required = key => {
  const value = process.env[key]
  assert(value, 'Set ' + key + ' on the signing Mac')
  return value
}
const archive = resolve(required('VX_DEVICE_ZIP'))
const digest = required('VX_DEVICE_SHA256')
const commit = required('VX_DEVICE_COMMIT')
const identity = required('EXACT_IDENTITY').toUpperCase()
const profile = resolve(required('EXACT_PROFILE'))
const udid = required('VX_DEVICE_UDID')
const output = required('VX_SIGNED_OUTPUT')
assert(isAbsolute(output), 'Use an absolute private output path')
assert(!existsSync(output), 'Choose a new, private output directory')
assert.match(digest, /^[0-9a-f]{64}$/)
assert.equal(hash(readFileSync(archive)), digest, 'Archive digest mismatch')
checkArchive(archive, 'native-go')
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim()
assert.match(commit, /^[0-9a-f]{40}$/)
const root = realpathSync(run('git', ['rev-parse', '--show-toplevel']))
const parent = realpathSync(dirname(output))
assert(
  parent !== root && !parent.startsWith(root + sep),
  'Keep signed output outside the checkout'
)
if (method === 'adhoc')
  run('git', ['merge-base', '--is-ancestor', commit, 'HEAD'])
else
  assert.equal(
    run('git', ['rev-parse', 'HEAD']),
    commit,
    'Check out the exact worker commit first'
  )
validateIdentity(
  run('security', ['find-identity', '-v', '-p', 'codesigning']),
  identity,
  method
)
const profileHash = hash(readFileSync(profile))
const input = run('security', ['cms', '-D', '-i', profile])
const details = JSON.parse(
  run(
    'python3',
    [
      '-c',
      `
import datetime,hashlib,json,plistlib,sys
p=plistlib.loads(sys.stdin.buffer.read())
e=p["Entitlements"]
print(json.dumps(dict(
    certificates=[hashlib.sha1(x).hexdigest().upper() for x in p["DeveloperCertificates"]],
    expires=p["ExpirationDate"].replace(tzinfo=datetime.timezone.utc).isoformat(),
    devices=p.get("ProvisionedDevices",[]), platforms=p["Platform"],
    allDevices=p.get("ProvisionsAllDevices",False), beta=e.get("beta-reports-active",False),
    debug=e.get("get-task-allow"), team=p["TeamIdentifier"][0],
    teamEntitlement=e["com.apple.developer.team-identifier"],
    prefix=p["ApplicationIdentifierPrefix"][0],app=e["application-identifier"])))
`
    ],
    { input }
  )
)
const entitlements = profileFor(method, details, identity, udid)
const temp = mkdtempSync(join(parent, '.native-go-sign-'))
try {
  run('ditto', ['-x', '-k', archive, temp])
  const kit = join(temp, 'native-go'),
    app = join(kit, 'NativeGo.app')
  noLinks(kit)
  const build = json(join(kit, 'build.json'))
  deviceBuild(build, commit)
  const plist = join(app, 'Info.plist')
  const field = key => run('plutil', ['-extract', key, 'raw', plist])
  assert.equal(field('VXRevision'), commit)
  assert.equal(field('CFBundleIdentifier'), 'app.vezham.native.go')
  assert.equal(field('DTPlatformName'), 'iphoneos')
  assert.equal(field('CFBundleExecutable'), 'NativeGo')
  assert(!existsSync(join(app, 'embedded.mobileprovision')))
  assert.match(
    run('xcrun', ['vtool', '-show-build', join(app, 'NativeGo')]),
    /platform +IOS$/m
  )
  run('codesign', ['--verify', '--deep', '--strict', app])
  const path = join(temp, 'sign.plist')
  writeFileSync(path, JSON.stringify(entitlements))
  run('plutil', ['-convert', 'xml1', path])
  copyFileSync(profile, join(app, 'embedded.mobileprovision'))
  assert(
    hash(readFileSync(join(app, 'embedded.mobileprovision'))) === profileHash,
    'Profile changed during signing'
  )
  run('codesign', [
    '--force',
    '--sign',
    identity,
    '--entitlements',
    path,
    '--generate-entitlement-der',
    '--timestamp=none',
    app
  ])
  run('codesign', ['--verify', '--deep', '--strict', app])
  const result = join(temp, 'signed')
  mkdirSync(result, { mode: 0o700 })
  if (method === 'adhoc') {
    exportIPA({
      app,
      out: result,
      temp,
      build,
      entitlements,
      identity,
      profileHash,
      expires: details.expires
    })
  } else {
    run('ditto', [app, join(result, 'NativeGo.app')])
    copyFileSync(join(kit, 'build.json'), join(result, 'build.json'))
  }
  assert(!existsSync(output), 'Output already exists')
  renameSync(result, output)
  console.log(
    method === 'adhoc'
      ? 'Verified NativeGo.ipa and install.json are ready in the private output directory.'
      : 'Development-signed client is ready in the private output directory.'
  )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
