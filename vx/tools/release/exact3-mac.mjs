import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import {
  releaseApps as apps,
  digest,
  proofDigest,
  verifyBuild
} from '../native-kit/exact3-payload.mjs'
import {
  copyForRecovery,
  createBuildRoot,
  withBuildMask
} from '../native-kit/exact3-work.mjs'
import { cli, env } from '../native-kit/exact3.mjs'
import {
  apiCompatibility,
  archiveOptions,
  replayResult,
  saveRollback
} from './exact3-archive.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'
import {
  command,
  exact,
  payload,
  retained,
  revision,
  stage,
  verifyApp,
  versions,
  workspace
} from './exact3-mac-inputs.mjs'
import { verifySymbols } from './exact3-symbols.mjs'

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
  const symbolUuid = verifySymbols(
    product,
    binary,
    report.result.dsym_archive,
    folder
  )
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
const checkApi = process.argv[3] === '--check-api'
if (lab || checkApi) assert.equal(product, 'todos')
const useArchive = replay || lab || checkApi
const hostedRecovery = process.argv[3] === '--hosted-notes-rollback'
const localCheck = measure || rollback || useArchive
const exercise = localCheck || hostedRecovery
const archive = archiveOptions(env, useArchive ? '--replay' : process.argv[3])
assert(Object.hasOwn(apps, product), 'Unknown release product')
if (product === 'crm')
  assert(!exercise, 'CRM requires a separate recovery check')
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
    ).measureTodosRelease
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
  if (checkApi) {
    assert(
      env.TODO_PREVIOUS_API_BIN && isAbsolute(env.TODO_PREVIOUS_API_BIN),
      'Set TODO_PREVIOUS_API_BIN to the archived Go fixture'
    )
    assert(isAbsolute(env.TODO_API_BIN))
  }
  if (lab)
    return (
      await import('../../../apps/todos-native/exact3/connected/mobile-mac.mjs')
    ).verifyLab
  return (
    await import('../../../apps/todos-native/exact3/connected/release.mjs')
  ).recoverTodosRelease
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
const folder = createBuildRoot(product)
try {
  const originalApi = checkApi ? env.TODO_PREVIOUS_API_BIN : env.TODO_API_BIN
  const proof = useArchive
    ? retained(product, archive, folder, originalApi)
    : sample(product, folder, commit)
  const candidate = checkApi ? digest(env.TODO_API_BIN) : undefined
  if (checkApi)
    assert.notEqual(
      candidate,
      proof.rollback.api,
      'Expected a different Go service'
    )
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
    } else if (checkApi) {
      assert.equal(
        digest(originalApi),
        proof.rollback.api,
        'Original Go fixture changed'
      )
      assert.equal(
        digest(env.TODO_API_BIN),
        candidate,
        'Selected Go service changed'
      )
      result = apiCompatibility(proof, commit, outcome, candidate)
    } else if (replay) result = replayResult(proof, commit, outcome)
    else {
      proof[measure ? 'performance' : 'rollback'] = outcome
      if (archive) {
        const sha = saveRollback(archive.dir, payload(product, folder), proof)
        console.log('Retained local rollback report SHA-256', sha)
      }
    }
  }
  // vx-bot/NOTE: Xcode's unsigned application target packages the same bytes we inspected.
  if (env.CI_XCODE_CLOUD === 'TRUE' && product === 'todos') {
    assert(!run && !exercise)
    assert.equal(env.CI_COMMIT, commit)
    assert.equal(env.VX_REVIEWED_COMMIT, commit)
    const app = join(
      workspace,
      'vx/tools/native/xcode-cloud/.pilot/ConnectedTodos.app'
    )
    copyForRecovery(payload(product, folder), app, proof.payload)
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
