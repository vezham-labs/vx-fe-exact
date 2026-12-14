import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { deviceBuild, deviceProfile } from './device-policy.mjs'
import { hash, json } from './previews.mjs'

assert(!process.env.GITHUB_ACTIONS, 'Run on a private signing Mac')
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
const output = resolve(required('VX_SIGNED_OUTPUT'))
assert(!existsSync(output), 'Choose a new, private output directory')
assert.match(digest, /^[0-9a-f]{64}$/)
assert.equal(hash(readFileSync(archive)), digest, 'Archive digest mismatch')
assert.equal(process.platform, 'darwin')
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim()
assert.equal(
  run('git', ['rev-parse', 'HEAD']),
  commit,
  'Check out the exact worker commit first'
)
const identities = run('security', ['find-identity', '-v', '-p', 'codesigning'])
assert(
  identities
    .split('\n')
    .some(line => line.includes(identity + ' "Apple Development:')),
  'Use an installed Apple Development identity'
)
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
    debug=e.get("get-task-allow",False), team=p["TeamIdentifier"][0],
    teamEntitlement=e["com.apple.developer.team-identifier"],
    prefix=p["ApplicationIdentifierPrefix"][0],app=e["application-identifier"])))
`
    ],
    { input }
  )
)
const entitlements = deviceProfile(details, identity, udid)
process.umask(0o077)
const temp = mkdtempSync(join(tmpdir(), 'native-go-sign-'))
try {
  run('ditto', ['-x', '-k', archive, temp])
  const kit = join(temp, 'native-go'),
    app = join(kit, 'NativeGo.app')
  deviceBuild(json(join(kit, 'build.json')), commit)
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
  const path = join(temp, 'development.plist')
  writeFileSync(path, JSON.stringify(entitlements))
  run('plutil', ['-convert', 'xml1', path])
  copyFileSync(profile, join(app, 'embedded.mobileprovision'))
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
  run('ditto', [app, join(result, 'NativeGo.app')])
  copyFileSync(join(kit, 'build.json'), join(result, 'build.json'))
  renameSync(result, output)
  console.log(
    'Development-signed client is ready in the private output directory. No device installation was attempted.'
  )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
