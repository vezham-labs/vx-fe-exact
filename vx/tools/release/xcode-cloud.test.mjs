import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

import { serializeReport } from './exact3-evidence.mjs'
import { repoRun, sampleReport, scratch } from './exact3-mac-fixtures.mjs'
import { apps, manifest, proofDigest } from './exact3-payload.mjs'
import {
  checkCloud,
  cloudAction,
  decodeLog,
  emit,
  lines
} from './xcode-cloud.mjs'

const env = {
  CI_XCODE_CLOUD: 'TRUE',
  CI_PRODUCT_PLATFORM: 'macOS',
  CI_START_CONDITION: 'manual',
  CI_XCODEBUILD_ACTION: 'build',
  CI_PRODUCT: 'ConnectedTodos',
  CI_PRODUCT_ID: randomUUID(),
  CI_PRIMARY_REPOSITORY_PATH: '/Volumes/workspace/repository',
  CI_PROJECT_FILE_PATH:
    '/Volumes/workspace/repository/vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj',
  CI_XCODEBUILD_EXIT_CODE: '0',
  CI_WORKFLOW_ID: randomUUID(),
  CI_BUILD_ID: randomUUID(),
  CI_COMMIT: repoRun.GITHUB_SHA,
  VX_REVIEWED_COMMIT: repoRun.GITHUB_SHA,
  CI_XCODE_SCHEME: 'ExactMacFirst'
}
const expected = {
  VX_XCODE_PRODUCT_ID: env.CI_PRODUCT_ID,
  VX_XCODE_WORKFLOW_ID: env.CI_WORKFLOW_ID,
  VX_XCODE_BUILD_ID: env.CI_BUILD_ID,
  VX_REVIEWED_COMMIT: env.CI_COMMIT
}
const pairFor = t => {
  const first = { action: cloudAction(env), reports: {} }
  for (const name of ['todos', 'notes']) {
    const r = sampleReport(t, name)
    Object.assign(r.toolchain, {
      exact: 'c4ad19469dad4a860ec2389223e894a86c683187',
      node: 'v24.19.0',
      swift: 'Swift\nTarget: arm64-apple-macosx26.0',
      rust: 'rustc 1.100.1 (test)',
      bun: '1.4.5',
      typescript: 'Version 7.0.2',
      esbuild: '0.28.2'
    })
    r.digest = proofDigest(r)
    r.buildId = randomUUID()
    first.reports[name] = r
  }
  const next = structuredClone(first)
  next.action.scheme = 'ExactMacSecond'
  for (const report of Object.values(next.reports))
    report.buildId = randomUUID()
  return [first, next]
}
test('manual unsigned Mac builds require a reviewed revision and two action logs', t => {
  for (const [key, value] of Object.entries({
    CI_XCODE_CLOUD: 'FALSE',
    CI_START_CONDITION: 'push',
    CI_XCODEBUILD_ACTION: 'archive',
    CI_PRODUCT: 'Notes',
    CI_PRODUCT_ID: '',
    CI_PROJECT_FILE_PATH: '/other/ConnectedTodos.xcodeproj',
    CI_BUNDLE_ID: apps.notes.id,
    CI_XCODEBUILD_EXIT_CODE: '1',
    CI_PRODUCT_PLATFORM: 'iOS',
    CI_COMMIT: 'e'.repeat(40),
    CI_XCODE_SCHEME: 'Other',
    CI_WORKFLOW_ID: '',
    CI_BUILD_ID: ''
  }))
    assert.throws(() => cloudAction({ ...env, [key]: value }))
  const pair = pairFor(t)
  const read = pair.map(r =>
    decodeLog(
      lines(r)
        .map(l => '[time] ' + l)
        .join('\r\n')
    )
  )
  assert.deepEqual(read, pair)
  const out = checkCloud(expected, read)
  assert.equal(out.digests.todos, pair[0].reports.todos.digest)
  assert.equal(out.digests.notes, pair[0].reports.notes.digest)
  assert.throws(() => checkCloud(expected, [pair[0], pair[0]]))
  for (const change of [
    b => (b.action.product = randomUUID()),
    b => (b.action.build = randomUUID()),
    b => (b.action.workflow = randomUUID()),
    b => (b.action.commit = 'f'.repeat(40)),
    b => delete b.reports.notes,
    b => (b.reports.todos.run = { id: '1' }),
    b => (b.reports.todos.symbolUuid = ''),
    b => (b.reports.notes.buildId = pair[0].reports.notes.buildId),
    b => (b.reports.todos.toolchain.exact = 'a'.repeat(40)),
    b => {
      b.reports.notes.payload[0].size++
      b.reports.notes.digest = proofDigest(b.reports.notes)
    }
  ]) {
    const diff = structuredClone(pair)
    change(diff[1])
    assert.throws(() => checkCloud(expected, diff))
  }
})
test('missing, duplicated and damaged Apple receipt lines fail closed', t => {
  const rows = lines(pairFor(t)[0])
  for (const changed of [
    rows.slice(1),
    rows.slice(0, -1),
    [...rows, rows[0]],
    [...rows, ...rows],
    [rows[0] + 'A', ...rows.slice(1)]
  ]) {
    assert.throws(() => decodeLog(changed.join('\n')))
  }
})
test('Xcode project shares two schemes and refuses automatic and archive actions before setup', () => {
  const dir = resolve(import.meta.dirname, '../native/xcode-cloud')
  const project = join(dir, 'ConnectedTodos.xcodeproj')
  const source = readFileSync(join(project, 'project.pbxproj'), 'utf8')
  assert(source.includes('PRODUCT_BUNDLE_IDENTIFIER = ' + apps.todos.id + ';'))
  assert(source.includes('CODE_SIGNING_ALLOWED = NO;'))
  assert(source.includes('ENABLE_USER_SCRIPT_SANDBOXING = YES;'))
  const files = [
    'Info.plist',
    'MacOS/ConnectedTodos',
    'Resources/ExactModules.json',
    'Resources/app.ibc',
    'Resources/plan.bin'
  ]
  const script = JSON.parse(source.match(/shellScript = (".*");/)[1])
  for (const [i, file] of files.entries()) {
    assert(
      source.includes('$(SRCROOT)/.pilot/ConnectedTodos.app/Contents/' + file)
    )
    assert(
      source.includes(
        '$(TARGET_BUILD_DIR)/$(FULL_PRODUCT_NAME)/Contents/' + file
      )
    )
    assert(
      script.includes(
        `/bin/cp -X "$SCRIPT_INPUT_FILE_${i}" "$SCRIPT_OUTPUT_FILE_${i}"`
      )
    )
  }
  assert(!script.includes('ditto'))
  for (const slot of ['First', 'Second']) {
    const scheme = readFileSync(
      join(project, 'xcshareddata/xcschemes/ExactMac' + slot + '.xcscheme'),
      'utf8'
    )
    assert(scheme.includes('BuildableName="ConnectedTodos.app"'))
  }
  for (const action of ['pre', 'post']) {
    const file = join(dir, 'ci_scripts/ci_' + action + '_xcodebuild.sh')
    assert(statSync(file).mode & 0o100)
    execFileSync('bash', ['-n', file])
    assert.throws(() =>
      execFileSync('bash', [file], {
        env: { ...env, CI_XCODEBUILD_ACTION: 'archive' },
        stdio: 'pipe'
      })
    )
  }
})

test('only the unchanged Xcode application produces a complete log receipt', t => {
  const root = scratch(t)
  const dest = join(root, 'vx/tools/native/xcode-cloud/.pilot')
  const built = join(root, 'Build/Products/Release/ConnectedTodos.app')
  mkdirSync(dest, { recursive: true })
  mkdirSync(built, { recursive: true })
  writeFileSync(join(built, 'sample'), 'unchanged')
  const [record] = pairFor(t)
  record.reports.todos.payload = manifest(built)
  record.reports.todos.digest = proofDigest(record.reports.todos)
  for (const [name, item] of Object.entries(record.reports))
    writeFileSync(join(dest, name + '.json'), serializeReport(item))
  const actual = {
    ...env,
    CI_PROJECT_FILE_PATH: join(
      root,
      'vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj'
    ),
    CI_PRIMARY_REPOSITORY_PATH: root,
    CI_DERIVED_DATA_PATH: root
  }
  assert.deepEqual(decodeLog(emit(actual).join('\n')), record)
  writeFileSync(join(built, 'sample'), 'changed')
  assert.throws(() => emit(actual), /Xcode changed/)
})

test('build-only Apple products must match the reviewed project and authenticated product ID', t => {
  const file = resolve(
    import.meta.dirname,
    '../native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh'
  )
  const script = readFileSync(file, 'utf8')
  const end = script.indexOf('[[ "$(uname -sm)"')
  assert(end > 0)
  const preflight = values =>
    execFileSync('bash', ['-eu', '-c', script.slice(0, end)], {
      env: values,
      stdio: 'pipe'
    })
  for (const values of [env, { ...env, CI_BUNDLE_ID: apps.todos.id }]) {
    preflight(values)
    assert.equal(cloudAction(values).product, env.CI_PRODUCT_ID)
  }
  for (const bad of [
    { CI_PRODUCT: 'Notes' },
    { CI_PRODUCT_ID: 'invalid' },
    { CI_BUNDLE_ID: '' },
    { CI_BUNDLE_ID: apps.notes.id },
    { CI_PROJECT_FILE_PATH: '/tmp/Other.xcodeproj' },
    { CI_START_CONDITION: 'push' },
    { CI_COMMIT: 'd'.repeat(40) }
  ]) {
    const values = { ...env, ...bad }
    assert.throws(() => preflight(values), JSON.stringify(bad))
    assert.throws(() => cloudAction(values))
  }
  const pair = pairFor(t)
  assert.throws(() =>
    checkCloud({ ...expected, VX_XCODE_PRODUCT_ID: randomUUID() }, pair)
  )
})
