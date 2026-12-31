import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { exact } from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  artifactDigest,
  digest
} from '../../../../vx/tools/native-kit/testing/ios-artifact.mjs'
import { buildSimulator } from './ios-build.mjs'

// vx-bot/NOTE: Use a disposable clone and a pinned source export. Private
// simulator evidence must never include a GitHub job or use a hosted receipt.
const work = realpathSync(env.LAB)
assert.equal(process.platform, 'darwin')
assert.equal(process.arch, 'arm64')
assert(!env.GITHUB_ACTIONS && !env.GITHUB_RUN_ID && !env.CI_XCODE_CLOUD)
assert.match(work, /^\/private\/tmp\/vezham27\.[a-zA-Z0-9]+$/)
const stat = lstatSync(work)
assert.equal(stat.uid, process.getuid())
assert.equal(stat.mode & 0o077, 0)
assert.equal(
  realpathSync(resolve(import.meta.dirname, '../../../..')),
  join(work, 'frontend')
)
assert.equal(env.EXACT_ROOT, join(work, 'exact3'))
const run = (command, ...args) =>
  execFileSync(command, args, { cwd: env.EXACT_ROOT, encoding: 'utf8' }).trim()
assert.equal(run('/usr/bin/git', 'rev-parse', 'HEAD'), exact)
assert.equal(
  run('/usr/bin/git', 'status', '--porcelain', '--untracked-files=no'),
  ''
)
const sdk = run(
  '/usr/bin/xcrun',
  '--sdk',
  'iphonesimulator',
  '--show-sdk-version'
)
const version = run('/usr/bin/xcodebuild', '-version')
assert.match(sdk, /^27\.\d+(?:\.\d+)?$/)
assert.match(version, /^Xcode 27(?:\.\d+){0,2}\nBuild version [A-Za-z0-9]+$/)
const commit = env.VX_PRIVATE_IOS_COMMIT
assert.match(commit, /^[a-f0-9]{40}$/)
const inputs = digest(join(work, 'frontend.tar'))
assert.equal(inputs, env.VX_PRIVATE_IOS_INPUT)
const source = readFileSync(join(work, 'frontend.tar'))
assert.equal(
  execFileSync('/usr/bin/git', ['get-tar-commit-id'], {
    input: source.subarray(0, 1024),
    encoding: 'utf8'
  }).trim(),
  commit
)
const exported = mkdtempSync(join(work, 'export-'))
run('/usr/bin/tar', '-xf', join(work, 'frontend.tar'), '-C', exported)
assert.equal(artifactDigest(join(work, 'frontend')), artifactDigest(exported))
console.log('Private simulator build', commit, sdk, version)
buildSimulator(work, {
  provider: 'private-mini',
  sdk,
  xcode: version.split(' ').at(-1),
  commit,
  inputs
})
