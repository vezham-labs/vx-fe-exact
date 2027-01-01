import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { revision } from '../../../../vx/tools/native-kit/exact3-runtime.mjs'
import { env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { digest } from '../../../../vx/tools/native-kit/testing/ios-artifact.mjs'
import { cloudContext } from '../../../../vx/tools/native-kit/xcode-context.mjs'
import { sources } from './source.mjs'

// vx-bot/NOTE: Use only the manual, unsigned build actions of ConnectedTodos.
// Preserve the Apple action identity across transfer to the lab.
const action = cloudContext(env)
assert.equal(env.CI_BRANCH, 'upgrade/exact3-2027-01')
assert.equal(env.VX_XCODE_NATIVE_GO, '1')
assert(!env.VX_XCODE_RECOVERY && !env.VX_XCODE_INCLUDE_IOS)
assert.equal(process.platform, 'darwin')
assert.equal(process.arch, 'arm64')
const repo = realpathSync(resolve(import.meta.dirname, '../../../..'))
assert.equal(repo, realpathSync(env.CI_PRIMARY_REPOSITORY_PATH))
const work = join(repo, 'vx/tools/native/xcode-cloud/.pilot')
assert.equal(env.EXACT_ROOT, join(work, 'exact3'))
const run = (command, ...args) =>
  execFileSync(command, args, { cwd: work, encoding: 'utf8' }).trim()
for (const [root, hash] of [
  [repo, action.commit],
  [env.EXACT_ROOT, revision]
]) {
  assert.equal(run('git', '-C', root, 'rev-parse', 'HEAD'), hash)
  assert.equal(
    run('git', '-C', root, 'status', '--porcelain', '--untracked-files=no'),
    ''
  )
}
const archive = join(work, 'export/NativeGo.zip')
if (action.scheme === 'ExactMacFirst') {
  process.env.VX_NATIVE_GO_CACHE = join(work, 'mac-preview')
  const { prepare } = await import('./build.mjs')
  const compile = prepare()
  const todos = compile(join(work, 'preview-todos'), sources('todos'))
  const notes = compile(join(work, 'preview-notes'), sources('notes'))
  assert.equal(todos.template, notes.template)
  assert.equal(notes.action, 'reused')
  assert.notEqual(todos.data.plan, notes.data.plan)
  const proof = {
    ...action,
    engine: revision,
    template: todos.template,
    target: 'macos'
  }
  writeFileSync(join(work, 'mac.json'), JSON.stringify(proof) + '\n', {
    flag: 'wx'
  })
  run('/usr/bin/zip', '-q', archive, 'mac.json')
  console.log('VX_GO_MAC', JSON.stringify(proof))
} else {
  const { buildSimulator } = await import('./ios-build.mjs')
  const sdk = run('xcrun', '--sdk', 'iphonesimulator', '--show-sdk-version')
  const xcode = run('xcodebuild', '-version').split(' ').at(-1)
  assert.match(sdk, /^27\.\d+(?:\.\d+)?$/)
  assert.match(xcode, /^27[A-Z][a-zA-Z0-9]+$/)
  buildSimulator(work, { ...action, sdk, xcode })
  run(
    '/usr/bin/ditto',
    '-c',
    '-k',
    '--norsrc',
    join(work, 'exact3-kit'),
    archive
  )
}
console.log(
  'VX_GO_EXPORT',
  action.scheme,
  action.commit,
  action.build,
  digest(archive)
)
