import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

import { hash, releaseApps } from '../native-kit/exact3-payload.mjs'
import { revision } from '../native-kit/exact3-runtime.mjs'
import { scratch } from './exact3-mac-fixtures.mjs'
import { earlier, restoreInputs } from './recovery-inputs.mjs'
import {
  checkRecovery,
  reviewRecovery,
  workerIdentity
} from './recovery-record.mjs'

const commit = 'a'.repeat(40)
const uuid = '60734d73-2711-4e1b-a1b4-7f379163073a'
const cloud = {
  CI_XCODE_CLOUD: 'TRUE',
  CI_START_CONDITION: 'manual',
  CI_PRODUCT_PLATFORM: 'macOS',
  CI_PRODUCT: 'ConnectedTodos',
  CI_PRIMARY_REPOSITORY_PATH: '/repo',
  CI_PROJECT_FILE_PATH:
    '/repo/vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj',
  CI_PRODUCT_ID: uuid,
  CI_WORKFLOW_ID: uuid,
  CI_BUILD_ID: uuid,
  CI_XCODEBUILD_ACTION: 'build',
  CI_XCODE_SCHEME: 'ExactMacFirst',
  VX_XCODE_RECOVERY: '1',
  CI_COMMIT: commit,
  VX_REVIEWED_COMMIT: commit
}
const gh = {
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'vezham-labs/vx-native-builds',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_REF: 'refs/heads/main',
  VX_REPO_VISIBILITY: 'private',
  RUNNER_ENVIRONMENT: 'github-hosted',
  VX_COMMIT: commit,
  VX_TARGET: 'android',
  GITHUB_SHA: 'b'.repeat(40),
  GITHUB_RUN_ID: '431',
  GITHUB_RUN_ATTEMPT: '1'
}
test('recovery refuses unreviewed, automatic, public and mixed comparison builds', () => {
  for (const [worker, changes] of [
    [
      cloud,
      [
        { CI_XCODE_SCHEME: 'Third' },
        { VX_XCODE_RECOVERY: '0' },
        { VX_XCODE_INCLUDE_IOS: '1' },
        { CI_XCODEBUILD_ACTION: 'archive' },
        { CI_START_CONDITION: 'branch' },
        { VX_REVIEWED_COMMIT: gh.GITHUB_SHA }
      ]
    ],
    [
      gh,
      [
        { VX_REPO_VISIBILITY: 'public' },
        { GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact' },
        { RUNNER_ENVIRONMENT: 'self-hosted' },
        { GITHUB_REF: 'refs/heads/timeline' },
        { GITHUB_EVENT_NAME: 'pull_request' },
        { VX_TARGET: 'ios' },
        { GITHUB_RUN_ATTEMPT: '0' }
      ]
    ]
  ]) {
    for (const change of changes)
      assert.throws(() => workerIdentity({ ...worker, ...change }, commit))
    assert.throws(() => workerIdentity(worker, gh.GITHUB_SHA))
  }
  for (const product of Object.keys(earlier))
    assert.throws(
      () => restoreInputs(product, () => Buffer.from('edited')),
      /Unexpected previous input/
    )
})
for (const [target, env] of [
  ['macos', cloud],
  ['ios', { ...cloud, CI_XCODE_SCHEME: 'ExactMacSecond' }],
  ['android', gh]
]) {
  test(
    'recovery accepts only the complete pinned ' +
      target +
      ' pair for each registered product',
    t => {
      const dir = scratch(t)
      const identity = workerIdentity(env, commit)
      assert.equal(identity.target, target)
      const packages = []
      for (const [product, ref] of Object.entries(earlier)) {
        const { id, executable } = releaseApps[product]
        for (const version of ['current', 'previous']) {
          const file =
            [product, target, version].join('-') +
            (target === 'android' ? '.apk' : '.zip')
          writeFileSync(join(dir, file), file)
          const proof = {
            android: { signer: hash('one') },
            ios: { appSHA256: hash('bundle' + file) },
            macos: {
              uuid,
              files: [
                {
                  file: 'Contents/MacOS/' + executable,
                  size: 1,
                  mode: 0o755,
                  sha256: hash(file)
                }
              ]
            }
          }[target]
          packages.push({
            product,
            version,
            target,
            file,
            client: version === 'current' ? commit : ref,
            applicationId: id,
            inputs: hash('source' + file),
            sha256: hash(file),
            ...proof
          })
        }
      }
      const data = {
        schema: 1,
        purpose: 'internal-recovery',
        distributable: false,
        identity,
        compiler: revision,
        packages
      }
      const verify = (value = data) => {
        writeFileSync(join(dir, 'recovery.json'), JSON.stringify(value))
        return checkRecovery(dir, identity)
      }
      assert.deepEqual(verify(), data)
      const review = {
        VX_RECOVERY_DIR: dir,
        VX_RECOVERY_INDEX: hash(JSON.stringify(data)),
        VX_RECOVERY_TARGET: target,
        VX_RECOVERY_SOURCE: commit
      }
      assert.equal(reviewRecovery(review).verifiedFiles, 6)
      for (const mismatch of [
        { VX_RECOVERY_SOURCE: gh.GITHUB_SHA },
        { VX_RECOVERY_INDEX: hash('different') },
        { VX_RECOVERY_TARGET: target === 'ios' ? 'android' : 'ios' }
      ])
        assert.throws(() => reviewRecovery({ ...review, ...mismatch }))
      writeFileSync(join(dir, packages[0].file), 'changed')
      assert.throws(() => reviewRecovery(review))
      writeFileSync(join(dir, packages[0].file), packages[0].file)
      for (const change of [
        { identity: { ...identity, commit: gh.GITHUB_SHA } },
        { distributable: true },
        { packages: packages.slice(1) },
        { extra: true }
      ])
        assert.throws(() => verify({ ...data, ...change }))
      for (const patch of [
        { client: commit },
        { applicationId: 'app.vezham.crm.exact3.lab' },
        { inputs: packages[0].inputs },
        { sha256: hash('edited') },
        { extra: true },
        { signer: hash('other') }
      ]) {
        const copy = structuredClone(data)
        Object.assign(copy.packages[1], patch)
        assert.throws(() => verify(copy))
      }
      writeFileSync(join(dir, 'debug.keystore'), 'unexpected')
      assert.throws(() => verify())
    }
  )
}
test('Xcode exports the checked sibling archive and rejects a mismatched product', t => {
  const root = scratch(t)
  const project = resolve(import.meta.dirname, '../native/xcode-cloud')
  const work = join(root, 'vx/tools/native/xcode-cloud/.pilot/export')
  const output = join(root, 'Build/Products/Release')
  const script = JSON.parse(
    readFileSync(
      join(project, 'ConnectedTodos.xcodeproj/project.pbxproj'),
      'utf8'
    ).match(/shellScript = (".*");/)[1]
  )
  const env = {
    ...process.env,
    ...cloud,
    CI_PRIMARY_REPOSITORY_PATH: root,
    CI_DERIVED_DATA_PATH: root,
    CI_XCODEBUILD_EXIT_CODE: '0',
    ACTION: 'build',
    CODE_SIGNING_ALLOWED: 'NO',
    SCRIPT_INPUT_FILE_5: join(work, 'NativeRecovery.zip'),
    SCRIPT_OUTPUT_FILE_5: join(root, 'resources'),
    SCRIPT_OUTPUT_FILE_6: join(output, 'NativeRecovery.zip'),
    SCRIPT_INPUT_FILE_6: join(work, 'NativeGo.zip'),
    SCRIPT_OUTPUT_FILE_7: join(output, 'NativeGo.zip')
  }
  mkdirSync(work, { recursive: true })
  mkdirSync(output, { recursive: true })
  const config = readFileSync(
    join(project, 'ConnectedTodos.xcodeproj/project.pbxproj'),
    'utf8'
  )
  assert(config.includes('$(SRCROOT)/.pilot/export/NativeRecovery.zip"'))
  assert(config.includes('$(TARGET_BUILD_DIR)/NativeRecovery.zip"'))
  for (let i = 0; i < 5; i++) {
    env['SCRIPT_INPUT_FILE_' + i] = join(root, 'in' + i)
    env['SCRIPT_OUTPUT_FILE_' + i] = join(root, 'out' + i)
    writeFileSync(env['SCRIPT_INPUT_FILE_' + i], 'sample')
  }
  const contents = 'archive'
  writeFileSync(join(work, 'NativeRecovery.zip'), contents)
  const check = () =>
    execFileSync('bash', [join(project, 'ci_scripts/ci_post_xcodebuild.sh')], {
      env,
      encoding: 'utf8',
      stdio: 'pipe'
    }).trim()
  assert.throws(check)
  // vx-bot/NOTE: The synthetic files have no extended attributes. Only Darwin cp
  // accepts -X. Keep the full Xcode command on macOS and test every copy on Linux.
  const portable = script.replaceAll('/bin/cp -X ', '/bin/cp ')
  const run = command => execFileSync('bash', ['-c', command], { env })
  run(portable)
  if (process.platform === 'darwin') run(script)
  assert.equal(check(), 'VX_RECOVERY_OUTPUT ' + hash(contents))
  writeFileSync(join(output, 'NativeRecovery.zip'), 'edited')
  assert.throws(check)
  delete env.VX_XCODE_RECOVERY
  const pre = readFileSync(
    join(project, 'ci_scripts/ci_pre_xcodebuild.sh'),
    'utf8'
  )
  assert.match(
    pre,
    /if \[\[ "\$\{VX_XCODE_NATIVE_GO:-\}" == 1 \]\]; then\n[^]*?exact3-mac\.mjs todos [^\n]+\n {2}node apps-internals\/native-go\/tools\/exact3\/cloud\.mjs\n {2}exit 0/
  )
  env.VX_XCODE_NATIVE_GO = '1'
  assert.throws(check)
  writeFileSync(join(work, 'NativeGo.zip'), 'simulator')
  run(portable)
  assert.equal(check(), 'VX_GO_OUTPUT ' + hash('simulator'))
  writeFileSync(join(output, 'NativeGo.zip'), 'changed')
  assert.throws(check)
})
