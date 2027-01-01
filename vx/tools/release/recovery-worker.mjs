import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import {
  buildAndroid,
  buildArgs,
  packageApple,
  verifySqlite
} from '../native-kit/exact3-lab.mjs'
import {
  digest,
  hash,
  manifest,
  releaseApps,
  verifyBuild
} from '../native-kit/exact3-payload.mjs'
import { revision as compiler } from '../native-kit/exact3-runtime.mjs'
import {
  createBuildRoot,
  stageInputs,
  withBuildMask
} from '../native-kit/exact3-work.mjs'
import { cli, env, prepareAndroidTools } from '../native-kit/exact3.mjs'
import { offlineBuilder, offlineDigest } from './exact3-android-offline.mjs'
import { verifyApp } from './exact3-mac-inputs.mjs'
import { verifySymbols } from './exact3-symbols.mjs'
import { earlier, stageRecovery } from './recovery-inputs.mjs'
import { checkRecovery, workerIdentity } from './recovery-record.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
const exact = env.EXACT_ROOT
const run = (cwd, settings, tool, ...args) =>
  execFileSync(tool, args, {
    cwd,
    env: settings,
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024
  }).trim()
const git = (cwd, ...args) => run(cwd, env, 'git', ...args)
const clean = () => {
  for (const [dir, commit] of [
    [workspace, identity.commit],
    [exact, compiler]
  ]) {
    assert.equal(git(dir, 'rev-parse', 'HEAD'), commit)
    assert.equal(git(dir, 'status', '--porcelain', '--untracked-files=no'), '')
  }
}
const identity = workerIdentity(env, git(workspace, 'rev-parse', 'HEAD'))
const apple = identity.provider === 'xcode-cloud'
const work = join(workspace, 'vx/tools/native/xcode-cloud/.pilot')
const out = apple
  ? join(work, 'recovery')
  : join(env.RUNNER_TEMP, 'native-recovery')
clean()
mkdirSync(out, { mode: 0o700 })
// vx-bot/NOTE: Android uses one temporary debug key per private job. Never export it or request credentials from a developer.
const android = (root, source, product, output, inputs) => {
  const execute = (tool, ...args) => {
    const settings = { ...env, EXACT_ANDROID_TOOLS: cli }
    if (product === 'crm' && tool === 'android/hybrid/build.sh') {
      const script = join(root, 'offline.sh')
      writeFileSync(script, offlineBuilder(exact), { flag: 'wx', mode: 0o600 })
      assert.equal(digest(script), offlineDigest)
      return run(exact, settings, '/bin/sh', script, ...args)
    }
    return run(exact, settings, tool, ...args)
  }
  const profile = product === 'crm' ? 'release' : 'host-dev'
  buildAndroid(
    execute,
    product,
    buildArgs(product, 'android', source, output, profile),
    output,
    profile
  )
  if (product !== 'crm') verifySqlite(source, output, inputs)
  const signers = execute('apksigner', 'verify', '--print-certs', output)
    .split('\n')
    .filter(line => /^Signer #\d+ certificate SHA-256 digest:/.test(line))
  assert.equal(signers.length, 1)
  const signer = signers[0].split(': ').at(-1)
  assert.match(signer, /^[0-9a-f]{64}$/)
  return { signer }
}
const mac = (root, source, product, output) => {
  const dest = join(root, 'payload')
  const result = JSON.parse(
    withBuildMask(() =>
      run(
        source,
        { ...env, TMPDIR: root },
        cli,
        'build',
        'macos',
        '--unsigned',
        '--release',
        '--version',
        '1.0.0',
        '--build-number',
        '1',
        '--out',
        dest,
        '--json'
      )
    )
  )
  const files = verifyBuild(product, dest, result)
  const { bundle, dsym_archive: archive } = result.result
  const binary = verifyApp(product, bundle)
  const uuid = verifySymbols(product, binary, archive, root)
  run(
    root,
    env,
    '/usr/bin/ditto',
    '-c',
    '-k',
    '--keepParent',
    '--norsrc',
    bundle,
    output
  )
  assert.deepEqual(manifest(bundle), files)
  return { uuid, files }
}
const simulator = (root, source, product, output) => {
  const products = join(root, 'products')
  const exec = (tool, ...args) =>
    run(exact, { ...env, EXACT_HOURLY_PRODUCTS: products }, tool, ...args)
  return {
    appSHA256: packageApple(
      exec,
      product,
      buildArgs(product, 'ios', source, output),
      output,
      products
    )
  }
}
const jobs = {
  [identity.target]: { ios: simulator, macos: mac, android }[identity.target]
}
const packages = []
for (const [target, build] of Object.entries(jobs)) {
  for (const product of Object.keys(earlier)) {
    for (const version of ['current', 'previous']) {
      const root =
        target === 'macos'
          ? createBuildRoot(product)
          : mkdtempSync(join(tmpdir(), 'vx-recovery-'))
      try {
        const source = join(root, 'source')
        if (target === 'android') {
          env.EXACT_TS_TOOLS_DIR = process.env.EXACT_TS_TOOLS_DIR
          prepareAndroidTools(root)
        }
        stageRecovery(source, product, target, version)
        const inputs = stageInputs(source)
        const file =
          [product, target, version].join('-') +
          (target === 'android' ? '.apk' : '.zip')
        const path = join(out, file)
        console.log('Checking', file)
        const result = build(root, source, product, path, inputs)
        const entry = {
          product,
          target,
          version,
          file,
          applicationId: releaseApps[product].id,
          client: version === 'previous' ? earlier[product] : identity.commit,
          inputs: hash(JSON.stringify(inputs)),
          sha256: digest(path),
          ...result
        }
        packages.push(entry)
        console.log('VX_KIT_FILE', file, entry.sha256)
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
  }
}
clean()
const receipt = {
  schema: 1,
  purpose: 'internal-recovery',
  distributable: false,
  identity,
  compiler,
  packages
}
const index = join(out, 'recovery.json')
assert(!existsSync(index))
writeFileSync(index, JSON.stringify(receipt, null, 2) + '\n', {
  mode: 0o600,
  flag: 'wx'
})
checkRecovery(out, identity)
console.log('VX_KIT_INDEX', digest(index))
if (apple) {
  const archive = join(work, 'export', 'NativeRecovery.zip')
  run(
    work,
    env,
    '/usr/bin/ditto',
    '-c',
    '-k',
    '--norsrc',
    '--keepParent',
    out,
    archive
  )
  console.log('VX_KIT_ARCHIVE', digest(archive))
}
