import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { test } from 'node:test'

import { readRelease } from './install.mjs'
import { hash } from './previews.mjs'
import {
  archive,
  checkRepo,
  ghEnvironment,
  retrieve
} from './private-release.mjs'

const repo = 'vezham-labs/vx-native-builds'
const remote = {
  id: 1496379132,
  full_name: repo,
  private: true,
  visibility: 'private',
  archived: false,
  permissions: { push: true },
  default_branch: 'main'
}
const stub = t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-private-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const source = join(dir, 'signed')
  const to = join(dir, 'installer')
  mkdirSync(source, { mode: 0o700 })
  const ipa = Buffer.from('fixture only')
  const record = {
    bundle: 'app.vezham.native.go',
    method: 'adhoc',
    commit: 'f'.repeat(40),
    target: 'aarch64-apple-ios',
    version: '1.0',
    build: '1',
    expires: new Date(Date.now() + 60000).toISOString(),
    binarySHA256: 'e'.repeat(64),
    sha256: hash(ipa)
  }
  const bytes = Buffer.from(JSON.stringify(record, null, 2) + '\n')
  writeFileSync(join(source, 'install.json'), bytes, { mode: 0o600 })
  writeFileSync(join(source, 'NativeGo.ipa'), ipa, { mode: 0o600 })
  writeFileSync(
    join(source, 'do-not-share.mobileprovision'),
    'never upload this'
  )
  const pin = hash(bytes)
  const tag = 'native-go-ios-' + pin
  const release = { tag_name: tag, draft: false, prerelease: true, assets: [] }
  const contents = []
  const calls = []
  const run = args => {
    calls.push(args)
    if (args[0] === 'release') {
      assert.equal(args[1], 'create')
      assert.equal(args[2], tag)
      assert.equal(args[args.indexOf('-R') + 1], repo)
      const files = args.slice(-2)
      assert.deepEqual(
        files.map(file => basename(file)),
        ['install.json', 'NativeGo.ipa']
      )
      for (const file of files) {
        const data = readFileSync(file)
        contents.push(data)
        release.assets.push({
          name: basename(file),
          id: contents.length,
          state: 'uploaded',
          size: data.length,
          digest: 'sha256:' + hash(data)
        })
      }
      return
    }
    assert.equal(args[0], 'api')
    if (args[1] === 'repos/' + repo) return Buffer.from(JSON.stringify(remote))
    if (args[1] === 'repos/' + repo + '/releases/tags/' + tag)
      return Buffer.from(JSON.stringify(release))
    assert.equal(args[3], 'Accept: application/octet-stream')
    assert(args[1].startsWith('repos/' + repo + '/releases/assets/'))
    return contents[Number(args[1].split('/').at(-1)) - 1]
  }
  return { source, to, pin, record, release, ipa, calls, contents, run }
}

test('release tools use the pinned private repository and never forward signing or preview credentials', t => {
  const { source, to, pin } = stub(t)
  for (const change of [
    { id: 1 },
    { full_name: 'vezham-labs/vx-fe-exact' },
    { archived: true },
    { visibility: 'public' },
    { private: false }
  ]) {
    const denied = args => {
      assert.deepEqual(args, ['api', 'repos/' + repo])
      return JSON.stringify({ ...remote, ...change })
    }
    assert.throws(() => checkRepo(denied), /original private/)
    assert.throws(() => archive(source, denied), /original private/)
    assert.throws(() => retrieve(to, pin, denied), /original private/)
  }
  assert(!existsSync(to))
  assert.deepEqual(
    ghEnvironment({
      GH_HOST: 'other',
      GH_TOKEN: 'read',
      EXACT_PROFILE: 'profile',
      VX_DEVICE_UDID: 'tester',
      VX_PREVIEW_TLS_KEY: 'key',
      GH_DEBUG: 'api'
    }),
    {
      GH_HOST: 'github.com',
      GH_PROMPT_DISABLED: '1',
      GH_NO_UPDATE_NOTIFIER: '1',
      GH_TOKEN: 'read'
    }
  )
})

test('private handoff checks both remote digests and preserves the signed bytes for the installer', t => {
  const { source, to, pin, record, ipa, run, calls } = stub(t)
  assert.equal(archive(source, run), pin)
  assert(!existsSync(calls.find(args => args[0] === 'release').at(-1)))
  assert.deepEqual(retrieve(to, pin, run), record)
  assert.deepEqual(readRelease(to), { record, ipa })
  assert.equal(statSync(to).mode & 0o077, 0)
  assert.throws(() => retrieve(to, pin, run), /fresh absolute/)
})

test('private handoff rejects unrelated, modified or incomplete assets without publishing local output', t => {
  const { source, to, pin, contents, run, release } = stub(t)
  archive(source, run)
  assert.throws(() => retrieve(to, 'latest', run), /VX_INSTALL_PIN/)
  release.draft = true
  assert.throws(() => retrieve(to, pin, run), /exact published/)
  release.draft = false
  release.assets.push({ name: 'extra' })
  assert.throws(() => retrieve(to, pin, run))
  release.assets.pop()
  const [metadata, binary] = release.assets
  metadata.digest = 'sha256:' + '0'.repeat(64)
  assert.throws(() => retrieve(to, pin, run), /asset digest/)
  metadata.digest = 'sha256:' + pin
  contents[1] = Buffer.alloc(binary.size)
  assert.throws(() => retrieve(to, pin, run), /Downloaded asset/)
  binary.digest = 'sha256:' + hash(contents[1])
  assert.throws(() => retrieve(to, pin, run), /asset digest/)
  assert(!existsSync(to))
})
