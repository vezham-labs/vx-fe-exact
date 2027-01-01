import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { kitRevision } from '../native-kit/exact3-kit.mjs'
import {
  buildAndroid,
  labRun,
  verifySqlite
} from '../native-kit/exact3-lab.mjs'
import { digest, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { accountBinding, verifyAccountDex } from './android-account.mjs'
import { androidDigest, androidEntries } from './exact3-android-evidence.mjs'
import { offlineBuilder, offlineDigest } from './exact3-android-offline.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
export const releaseArgs = (source, output) => [
  'android/hybrid/build.sh',
  source,
  '--out',
  output,
  '--profile',
  'release',
  '--core',
  '--steps'
]

// vx-bot/NOTE: The checked arguments still go through buildAndroid. Use a private
// temporary copy for CRM so neither the checkout nor the other two apps change.
const offlineRunner =
  ({ root, exact, bundle, source, output, exec }) =>
  (tool, ...args) => {
    if (tool !== 'android/hybrid/build.sh') return exec(tool, ...args)
    assert.equal(bundle, 'app.vezham.crm')
    assert.deepEqual([tool, ...args], releaseArgs(source, output))
    const script = join(root, 'crm-offline.sh')
    writeFileSync(script, offlineBuilder(exact), { flag: 'wx', mode: 0o600 })
    assert.equal(digest(script), offlineDigest)
    return exec('/bin/sh', script, ...args)
  }

// vx-bot/NOTE: Use the pinned builder's disposable local signer. Never upload an APK or keystore.
export const compareBuild = ({ root, product, inputs, env, cli, account }) => {
  const {
    EXACT_ROOT: exact,
    VX_SLOT: slot,
    GITHUB_SHA: commit,
    ANDROID_HOME: sdk,
    EXACT_TS_TOOLS_DIR: tools
  } = env
  const { bundle } = labRun(env, commit, product, 'android')
  assert.equal(env.VX_TARGET, 'android')
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted')
  assert.equal(process.platform, 'linux')
  assert.equal(process.arch, 'x64')
  assert(env.RUNNER_NAME)
  assert.equal(realpathSync(exact), join(env.GITHUB_WORKSPACE, 'exact3'))
  assert.equal(realpathSync(workspace), join(env.GITHUB_WORKSPACE, 'frontend'))
  const run = runInfo(env, slot, commit)
  const exec = (tool, ...args) =>
    execFileSync(tool, args, {
      cwd: exact,
      env: { ...env, EXACT_ANDROID_TOOLS: cli },
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit']
    }).trim()
  const verify = () => {
    for (const [directory, sha] of [
      [workspace, commit],
      [exact, kitRevision]
    ]) {
      assert.equal(exec('git', '-C', directory, 'rev-parse', 'HEAD'), sha)
      assert.equal(
        exec(
          'git',
          '-C',
          directory,
          'status',
          '--porcelain',
          '--untracked-files=no'
        ),
        ''
      )
    }
  }
  verify()
  const platform = 'android-37.2',
    buildTools = '37.0.0',
    ndk = '27.1.12297006'
  const bin = join(sdk, 'build-tools', buildTools)
  const toolchain = {
    exact: kitRevision,
    platform,
    buildTools,
    ndk,
    rust: exec('rustc', '--version'),
    java: exec('javac', '-version'),
    bun: exec('bun', '--version'),
    node: process.version,
    cargoLock: digest(join(exact, 'Cargo.lock')),
    standardLock: digest(
      join(
        exec('rustc', '--print', 'sysroot'),
        'lib/rustlib/src/rust/library/Cargo.lock'
      )
    ),
    bunLock: digest(join(exact, 'bun.lock')),
    libraries: digest(
      join(workspace, 'vx/tools/native-kit/exact3-android-libs.json')
    ),
    esbuild: digest(join(tools, 'bin/esbuild')),
    tsc: digest(join(tools, 'lib/tsc')),
    androidJar: digest(join(sdk, 'platforms', platform, 'android.jar')),
    d8: digest(join(bin, 'lib/d8.jar')),
    clang: digest(
      join(sdk, 'ndk', ndk, 'toolchains/llvm/prebuilt/linux-x86_64/bin/clang')
    ),
    androidTool: digest(join(bin, 'aapt2'))
  }
  const source = join(root, product)
  assert.deepEqual(manifest(source), inputs)
  const output = join(root, product + '.apk')
  const metadata = buildAndroid(
    product === 'crm'
      ? offlineRunner({ root, exact, bundle, source, output, exec })
      : exec,
    product,
    releaseArgs(source, output),
    output,
    'release'
  )
  const entries = androidEntries(output, product)
  if (product === 'todos') {
    assert.deepEqual(
      accountBinding(metadata),
      account,
      'Packaged sign-in provider differs from the checked source'
    )
    verifyAccountDex(output, entries)
  } else assert.equal(account, undefined)
  exec('zipalign', '-c', '-P', '16', '4', output)
  if (product !== 'crm') verifySqlite(source, output, inputs)
  verify()
  const build = {
    bundle,
    profile: 'release',
    cleartext: false,
    abi: 'arm64-v8a',
    tools: toolchain,
    inputs,
    entries,
    ...(product === 'crm' ? { offlinePackager: offlineDigest } : {}),
    ...(account ? { account } : {})
  }
  const report = {
    run,
    commit,
    product,
    runner: hash(env.RUNNER_NAME),
    buildId: randomUUID(),
    apk: digest(output),
    build,
    digest: androidDigest(build)
  }
  const name = 'android-' + slot + '-' + product + '.json'
  const body = serializeReport(report)
  writeFileSync(join(env.RUNNER_TEMP, name), body, { flag: 'wx', mode: 0o600 })
  appendFileSync(
    env.GITHUB_OUTPUT,
    product + '=' + JSON.stringify(report) + '\n'
  )
  console.log(name, 'SHA-256', hash(body))
}
