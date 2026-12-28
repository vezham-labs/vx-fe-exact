import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

import { stageConnected, stageNotes } from '../native/exact3-stage.mjs'
import { cli, env } from '../native/exact3.mjs'
import {
  archiveOptions,
  openRollback,
  replayResult,
  saveRollback
} from './exact3-archive.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'
import {
  apps,
  digest,
  proofDigest,
  verifyBuild,
  verifyLinkerStamp
} from './exact3-payload.mjs'
import { verifySymbols } from './exact3-symbols.mjs'
import {
  copyForRecovery,
  createBuildRoot,
  stageInputs,
  withBuildMask
} from './exact3-work.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
const exact = env.EXACT_ROOT
const command = (program, ...args) =>
  execFileSync(program, args, { env, encoding: 'utf8' }).trim()
const revision = dir => {
  const git = (...args) => command('git', '-C', dir, ...args)
  assert.equal(git('status', '--porcelain'), '', 'Use a clean checkout: ' + dir)
  return git('rev-parse', 'HEAD')
}

const versions = () => {
  const tools = env.EXACT_TS_TOOLS_DIR
  assert(tools, 'Install the pinned Exact TypeScript tools')
  const tsc = join(tools, 'lib/tsc')
  const esbuild = join(tools, 'bin/esbuild')
  const standard = join(
    command('rustc', '--print', 'sysroot'),
    'lib/rustlib/src/rust/library/Cargo.lock'
  )
  const toolchain = {
    exact: revision(exact),
    node: process.version,
    swift: command('xcrun', 'swiftc', '--version'),
    xcode: command('xcodebuild', '-version'),
    sdk: command('xcrun', '--sdk', 'macosx', '--show-sdk-build-version'),
    mac: command('sw_vers', '-buildVersion'),
    rust: command('rustc', '--version'),
    cargo: command('cargo', '--version'),
    bun: command('bun', '--version'),
    esbuild: command(esbuild, '--version'),
    typescript: command(tsc, '--version'),
    esbuildDigest: digest(esbuild),
    typescriptDigest: digest(tsc),
    standardLock: digest(standard),
    cargoLock: digest(join(exact, 'Cargo.lock')),
    bunLock: digest(join(exact, 'bun.lock')),
    pnpmLock: digest(join(workspace, 'pnpm-lock.yaml'))
  }
  assert.match(toolchain.rust, /^rustc 1\.100\.1 /)
  assert.equal(toolchain.bun, '1.4.5')
  assert.equal(toolchain.typescript, 'Version 7.0.2')
  assert.equal(toolchain.esbuild, '0.28.2')
  return toolchain
}

const verifyApp = (product, bundle) => {
  const info = JSON.parse(
    command(
      'plutil',
      '-convert',
      'json',
      '-o',
      '-',
      join(bundle, 'Contents/Info.plist')
    )
  )
  const { id, executable } = apps[product]
  assert.equal(info.CFBundleIdentifier, id)
  assert.equal(info.CFBundleExecutable, executable)
  assert.equal(info.CFBundleVersion, '1')
  assert.equal(info.CFBundleShortVersionString, '1.0.0')
  const binary = join(bundle, 'Contents/MacOS', executable)
  assert.equal(command('xcrun', 'lipo', '-archs', binary), 'arm64')
  const stamp = spawnSync('/usr/bin/codesign', ['-d', '--verbose=4', binary], {
    env,
    encoding: 'utf8'
  })
  if (stamp.error) throw stamp.error
  assert.equal(stamp.status, 0, stamp.stderr)
  verifyLinkerStamp(stamp.stderr)
  return binary
}

const stage = (product, source) => {
  if (product === 'todos') stageConnected(source)
  else stageNotes(source)
  return stageInputs(source)
}

const sample = (product, folder, commit) => {
  const source = join(folder, 'source')
  const output = join(folder, 'payload')
  const toolchain = versions()
  const inputs = stage(product, source)
  const args = [
    'build',
    'macos',
    '--unsigned',
    '--release',
    '--version',
    '1.0.0',
    '--build-number',
    '1',
    '--out',
    output,
    '--json'
  ]
  const built = withBuildMask(() =>
    spawnSync(cli, args, {
      env: { ...env, TMPDIR: folder },
      cwd: source,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit']
    })
  )
  if (built.error) throw built.error
  if (built.status !== 0)
    throw new Error('Unsigned Mac build failed: ' + built.stdout.slice(0, 3000))
  const report = JSON.parse(built.stdout)
  const payload = verifyBuild(product, output, report)
  // vx-bot/NOTE: The compiler has exited. Release only this build's scratch files before unpacking symbols and starting recovery on low-space Macs.
  if (exercise)
    rmSync(join(source, '.exact', 'build', 'macos', 'work'), {
      recursive: true,
      force: true
    })
  const binary = verifyApp(product, report.result.bundle)
  const symbolUuid = verifySymbols(binary, report.result.dsym_archive, folder)
  assert.equal(revision(workspace), commit)
  assert.equal(revision(exact), toolchain.exact)
  const proof = { product, commit, toolchain, inputs, payload }
  return {
    ...proof,
    // vx-bot/NOTE: The invocation ID belongs to the report. It must not change the reproducible app or its digest.
    buildId: randomUUID(),
    digest: proofDigest(proof),
    symbolUuid,
    symbols: digest(report.result.dsym_archive)
  }
}

const product = process.argv[2]
const rollback = process.argv[3] === '--rollback'
const measure = process.argv[3] === '--measure'
const replay = process.argv[3] === '--replay'
const lab = process.argv[3] === '--lab'
if (lab) assert.equal(product, 'todos')
const hostedRecovery = process.argv[3] === '--hosted-notes-rollback'
const localCheck = measure || rollback || replay || lab
const exercise = localCheck || hostedRecovery
const archive = archiveOptions(env, lab ? '--replay' : process.argv[3])
assert(Object.hasOwn(apps, product), 'Expected todos or notes')
assert(process.argv.length === 3 || (process.argv.length === 4 && exercise))
const localRunner = async () => {
  assert(env.GITHUB_ACTIONS !== 'true', 'Use the local Mac verification target')
  if (measure && product === 'todos') {
    assert(
      env.TODO_API_BIN && isAbsolute(env.TODO_API_BIN),
      'Set TODO_API_BIN to the local Go fixture'
    )
    realpathSync(env.TODO_API_BIN)
    return (
      await import('../../../apps/todos-native/exact3/connected/release.mjs')
    ).measureRelease
  }
  if (measure) {
    const { measureRelease } =
      await import('../../../apps/notes-native/exact3/measure-mac.mjs')
    return measureRelease
  }
  if (product === 'notes') {
    assert(
      env.NOTES_MAC_APP && isAbsolute(env.NOTES_MAC_APP),
      'Set NOTES_MAC_APP to a trusted cached Notes client'
    )
    realpathSync(env.NOTES_MAC_APP)
    return (await import('../../../apps/notes-native/exact3/release.mjs'))
      .recoverRelease
  }
  assert(
    env.TODO_API_BIN && env.TODO_RESTORE_MAC,
    'Set TODO_API_BIN and TODO_RESTORE_MAC for release recovery'
  )
  realpathSync(env.TODO_API_BIN)
  realpathSync(env.TODO_RESTORE_MAC)
  if (lab)
    return (
      await import('../../../apps/todos-native/exact3/connected/mobile-mac.mjs')
    ).verifyLab
  return (
    await import('../../../apps/todos-native/exact3/connected/release.mjs')
  ).recoverRelease
}
// vx-bot/NOTE: The protected workflow only accepts a pinned previous Notes app. Archives and other local actions stay local.
const hostedRunner = async () => {
  assert.equal(product, 'notes')
  assert.equal(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.equal(env.VX_MAC_SLOT, 'first')
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted')
  const { notesRecovery } = await import('./exact3-notes-restore.mjs')
  return notesRecovery()
}
assert.equal(process.platform, 'darwin')
assert.equal(process.arch, 'arm64')
const commit = revision(workspace)
const run =
  env.GITHUB_ACTIONS === 'true'
    ? runInfo(env, env.VX_MAC_SLOT, commit)
    : undefined
const check = hostedRecovery
  ? await hostedRunner()
  : localCheck
    ? await localRunner()
    : undefined
const destination = env.VX_MAC_REPORT
if (destination) assert(isAbsolute(destination))
// vx-bot/NOTE: The developer shell can carry reduced optimization settings. Release samples use Exact's own shipping profile.
for (const key of Object.keys(env)) {
  if (
    /^(CARGO_PROFILE_|CARGO_TARGET_|RUSTFLAGS$|CARGO_ENCODED_RUSTFLAGS$|RUSTC_WRAPPER$|RUSTC_WORKSPACE_WRAPPER$)/.test(
      key
    )
  )
    delete env[key]
}
Object.assign(env, {
  CARGO_INCREMENTAL: '0',
  CARGO_NET_OFFLINE: 'true',
  SOURCE_DATE_EPOCH: command(
    'git',
    '-C',
    workspace,
    'show',
    '-s',
    '--format=%ct',
    commit
  ),
  ZERO_AR_DATE: '1',
  TZ: 'UTC',
  LC_ALL: 'C'
})
const retained = folder => {
  const current = {
    inputs: stage(product, join(folder, 'source')),
    toolchain: versions(),
    restore: digest(
      product === 'todos'
        ? join(env.TODO_RESTORE_MAC, 'Contents/MacOS/Connected Todos')
        : join(env.NOTES_MAC_APP, 'Contents/MacOS/Vezham Notes')
    ),
    api: product === 'todos' ? digest(env.TODO_API_BIN) : undefined
  }
  const { bundle, proof } = openRollback(archive, product, current)
  const path = payload(folder)
  copyForRecovery(bundle, path, proof.payload)
  verifyApp(product, path)
  return proof
}

const payload = folder =>
  join(folder, 'payload', apps[product].executable + '.app')
const folder = createBuildRoot(product)
try {
  const proof =
    replay || lab ? retained(folder) : sample(product, folder, commit)
  let result = proof
  if (check) {
    const outcome = await check(folder, proof)
    assert.equal(revision(workspace), commit)
    assert.equal(revision(exact), proof.toolchain.exact)
    if (lab) {
      result = {
        kind: 'mac-lab-rehearsal',
        product,
        commit: proof.commit,
        verifiedAt: commit,
        rollbackFile: archive.expected,
        ...outcome
      }
    } else if (replay) result = replayResult(proof, commit, outcome)
    else {
      proof[measure ? 'performance' : 'rollback'] = outcome
      if (archive) {
        const sha = saveRollback(archive.dir, payload(folder), proof)
        console.log('Retained local rollback report SHA-256', sha)
      }
    }
  }
  if (run) proof.run = run
  const data = serializeReport(result)
  if (destination) writeFileSync(destination, data, { flag: 'wx', mode: 0o600 })
  console.log(data)
  if (run)
    appendFileSync(env.GITHUB_OUTPUT, 'report=' + JSON.stringify(proof) + '\n')
} finally {
  rmSync(folder, { force: true, recursive: true })
}
