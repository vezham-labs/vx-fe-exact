import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import { hash } from './previews.mjs'

const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: 'pipe' }).trim()
export const noLinks = dir => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const stat = lstatSync(path)
    assert(
      stat.isDirectory() || (stat.isFile() && stat.nlink === 1),
      'Unexpected link or special file in app'
    )
    if (stat.isDirectory()) noLinks(path)
  }
}
export const checkArchive = (archive, folder) => {
  const contents = run('unzip', '-Z1', archive).split('\n')
  assert(
    contents.length &&
      contents.every(
        path =>
          path.startsWith(folder + '/') &&
          !path.split('/').includes('..') &&
          !path.includes('\\')
      ),
    'Unexpected archive structure'
  )
}
export const packIPA = (app, out, temp) => {
  const payload = join(temp, 'Payload')
  mkdirSync(payload)
  noLinks(app)
  renameSync(app, join(payload, 'NativeGo.app'))
  const ipa = join(out, 'NativeGo.ipa')
  run('ditto', '-c', '-k', '--norsrc', '--keepParent', payload, ipa)
  chmodSync(ipa, 0o600)
  checkArchive(ipa, 'Payload')
  const extracted = join(temp, 'audit')
  run('ditto', '-x', '-k', ipa, extracted)
  noLinks(extracted)
  assert.deepEqual(readdirSync(join(extracted, 'Payload')), ['NativeGo.app'])
  return { ipa, app: join(extracted, 'Payload/NativeGo.app') }
}
export const installMetadata = (record, now = Date.now()) => {
  assert.equal(record.method, 'adhoc')
  assert.equal(record.bundle, 'app.vezham.native.go')
  assert.equal(record.target, 'aarch64-apple-ios')
  assert.match(record.commit, /^[a-f\d]{40}$/)
  assert.match(record.sha256, /^[a-f\d]{64}$/)
  if (record.binarySHA256 !== undefined)
    assert.match(record.binarySHA256, /^[a-f\d]{64}$/)
  assert.match(record.version, /^\d+(?:\.\d+){0,2}$/)
  assert.match(record.build, /^\d+(?:\.\d+){0,2}$/)
  assert(Date.parse(record.expires) > now, 'The provisioning profile expired')
  return record
}
export const exportIPA = ({
  app,
  out,
  temp,
  build,
  entitlements,
  identity,
  profileHash,
  expires
}) => {
  const saved = packIPA(app, out, temp)
  const signed = saved.app
  run('codesign', '--verify', '--deep', '--strict', signed)
  const cert = join(temp, 'cert-')
  run('codesign', '-d', '--extract-certificates=' + cert, signed)
  const fingerprint = createHash('sha1')
    .update(readFileSync(cert + '0'))
    .digest('hex')
    .toUpperCase()
  assert(fingerprint === identity, 'Unexpected IPA signing certificate')
  const rights = execFileSync(
    'codesign',
    ['-d', '--entitlements', '-', '--xml', signed],
    { stdio: 'pipe' }
  )
  const actual = JSON.parse(
    execFileSync('plutil', ['-convert', 'json', '-o', '-', '-'], {
      input: rights,
      encoding: 'utf8'
    })
  )
  assert.deepEqual(actual, entitlements, 'Signed entitlements changed')
  assert(
    hash(readFileSync(join(signed, 'embedded.mobileprovision'))) ===
      profileHash,
    'Embedded profile changed'
  )
  const field = key =>
    run('plutil', '-extract', key, 'raw', join(signed, 'Info.plist'))
  assert.equal(field('VXRevision'), build.commit)
  assert.equal(field('CFBundleIdentifier'), build.bundle)
  const record = installMetadata({
    bundle: build.bundle,
    method: 'adhoc',
    commit: build.commit,
    target: build.target,
    version: field('CFBundleShortVersionString'),
    build: field('CFBundleVersion'),
    expires,
    binarySHA256: hash(readFileSync(join(signed, 'NativeGo'))),
    sha256: hash(readFileSync(saved.ipa))
  })
  writeFileSync(
    join(out, 'install.json'),
    JSON.stringify(record, null, 2) + '\n',
    { mode: 0o600, flag: 'wx' }
  )
}
