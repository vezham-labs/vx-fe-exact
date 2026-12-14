import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'

import { readRelease } from './install.mjs'
import { installMetadata } from './ipa.mjs'
import { hash, home } from './previews.mjs'

const repo = 'vezham-labs/vx-native-builds'
const api = 'repos/' + repo
const metadata = 'install.json'
const binary = 'NativeGo.ipa'
const limit = 256 * 1024 * 1024

export const ghEnvironment = env => {
  const config = {
    GH_PROMPT_DISABLED: '1',
    GH_NO_UPDATE_NOTIFIER: '1',
    GH_HOST: 'github.com'
  }
  for (const key of ['PATH', 'HOME', 'TMPDIR', 'GH_TOKEN', 'GH_CONFIG_DIR'])
    if (env[key]) config[key] = env[key]
  return config
}
const gh = (args, maxBuffer = 1024 * 1024) => {
  try {
    return execFileSync('gh', args, {
      env: ghEnvironment(process.env),
      stdio: 'pipe',
      timeout: 180000,
      maxBuffer
    })
  } catch {
    throw new Error(
      'Private GitHub request failed. Check access, target and existing releases before retrying.'
    )
  }
}

export const checkRepo = (run = gh) => {
  const details = JSON.parse(run(['api', api]))
  assert(
    details.id === 1496379132 &&
      details.full_name === repo &&
      details.private === true &&
      details.visibility === 'private' &&
      !details.archived,
    'Expected the original private vx-native-builds repository'
  )
  return details
}

const readAsset = (run, asset, digest, maximum) => {
  assert(
    Number.isSafeInteger(asset.id) &&
      asset.id > 0 &&
      asset.size > 0 &&
      asset.size <= maximum &&
      asset.state === 'uploaded',
    'Invalid asset'
  )
  assert(asset.digest === 'sha256:' + digest, 'GitHub asset digest mismatch')
  const bytes = run(
    [
      'api',
      api + '/releases/assets/' + asset.id,
      '-H',
      'Accept: application/octet-stream'
    ],
    maximum
  )
  assert(
    bytes.length === asset.size && hash(bytes) === digest,
    'Downloaded asset mismatch'
  )
  return bytes
}

const lookup = (run, tag) => {
  const release = JSON.parse(run(['api', api + '/releases/tags/' + tag]))
  assert(
    release.tag_name === tag &&
      release.draft === false &&
      release.prerelease === true,
    'Expected the exact published prerelease'
  )
  assert.deepEqual(
    release.assets.map(a => a.name).sort(),
    [binary, metadata].sort()
  )
  return Object.fromEntries(release.assets.map(asset => [asset.name, asset]))
}

const save = (dir, name, bytes) =>
  writeFileSync(join(dir, name), bytes, { mode: 0o600, flag: 'wx' })

export const archive = (dir, run = gh) => {
  const { record, ipa } = readRelease(dir)
  assert(ipa.length <= limit, 'Package exceeds the internal installer limit')
  const {
    bundle,
    method,
    commit,
    target,
    version,
    build,
    expires,
    binarySHA256,
    sha256
  } = record
  const bytes = Buffer.from(
    JSON.stringify(
      {
        bundle,
        method,
        commit,
        target,
        version,
        build,
        expires,
        binarySHA256,
        sha256
      },
      null,
      2
    ) + '\n'
  )
  const pin = hash(bytes)
  const tag = 'native-go-ios-' + pin
  const root = mkdtempSync(join(tmpdir(), 'vx-release-'))
  try {
    save(root, binary, ipa)
    save(root, metadata, bytes)
    const destination = checkRepo(run)
    assert(
      destination.permissions?.push && destination.default_branch === 'main',
      'Private release access required'
    )
    // vx-bot/NOTE: Only upload the two verified snapshots. Never let gh expand a directory or use the current public repository.
    run([
      'release',
      'create',
      tag,
      '-R',
      repo,
      '--target',
      'main',
      '--prerelease',
      '--latest=false',
      '--title',
      'Native Go iOS ' + version + ' (' + build + ')',
      '--notes',
      'Source revision ' + commit,
      join(root, metadata),
      join(root, binary)
    ])
    const assets = lookup(run, tag)
    for (const [name, data] of [
      [metadata, bytes],
      [binary, ipa]
    ]) {
      const asset = assets[name]
      assert(
        asset.state === 'uploaded' &&
          asset.size === data.length &&
          asset.digest === 'sha256:' + hash(data),
        'Remote release verification failed'
      )
    }
    return pin
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

export const retrieve = (output, pin, run = gh) => {
  assert.match(
    pin,
    /^[a-f0-9]{64}$/,
    'Set VX_INSTALL_PIN to the digest provided by the signing Mac'
  )
  assert(
    output && isAbsolute(output) && !existsSync(output),
    'Choose a fresh absolute VX_SIGNED_OUTPUT path'
  )
  const parent = realpathSync(dirname(output))
  const root = realpathSync(resolve(home, '../..'))
  assert(
    parent !== root && !parent.startsWith(root + sep),
    'Use private storage outside the checkout'
  )
  checkRepo(run)
  const assets = lookup(run, 'native-go-ios-' + pin)
  const bytes = readAsset(run, assets[metadata], pin, 4096)
  const record = installMetadata(JSON.parse(bytes))
  const ipa = readAsset(run, assets[binary], record.sha256, limit)
  const stage = mkdtempSync(join(parent, '.vx-install-'))
  try {
    save(stage, metadata, bytes)
    save(stage, binary, ipa)
    readRelease(stage)
    assert(!existsSync(output), 'Output already exists')
    renameSync(stage, output)
  } finally {
    if (existsSync(stage)) rmSync(stage, { recursive: true, force: true })
  }
  return record
}
