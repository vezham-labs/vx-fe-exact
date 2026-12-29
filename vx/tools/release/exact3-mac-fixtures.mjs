import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { stageConnected, stageNotes } from '../native/exact3-stage.mjs'
import { runInfo } from './exact3-evidence.mjs'
import {
  apps,
  hash,
  manifest,
  proofDigest,
  verifyBuild
} from './exact3-payload.mjs'

export const scratch = t => {
  const dir = mkdtempSync(join(tmpdir(), 'mac-release-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
export const productFiles = (t, product) => {
  const output = scratch(t)
  const { id, executable, provider, operations } = apps[product]
  const bundle = join(output, executable + '.app')
  const file = part => join(bundle, 'Contents', part)
  const plan = hash('plan')
  const symbols = join(
    output,
    executable + '-' + plan.slice(0, 12) + '.dSYM.zip'
  )
  const report = {
    verb: 'build',
    verdict: 'pass',
    exit_code: 0,
    findings: [],
    result: {
      target: 'macos',
      profile: 'direct',
      flavor: 'release',
      release: true,
      signed: false,
      distributable: false,
      notarized: false,
      build_mode: 'local-xcode',
      plan_digest: plan,
      bundle,
      dsym_archive: symbols
    }
  }
  mkdirSync(file('MacOS'), { recursive: true })
  mkdirSync(file('Resources'))
  const exe = file('MacOS/' + executable)
  writeFileSync(file('Info.plist'), 'info')
  writeFileSync(exe, 'executable bytes', { mode: 0o755 })
  writeFileSync(file('Resources/plan.bin'), 'plan')
  writeFileSync(file('Resources/app.ibc'), 'compiled')
  writeFileSync(symbols, 'debug')
  const metadata = {
    target: 'macos',
    grants: [],
    implementations: { [provider]: hash('source') },
    surface: {
      artifact_id: id,
      artifact_kind: 'main-executable',
      entries: operations.map(symbol_name => ({
        symbol_name,
        provider: 'default',
        package_id: provider,
        slice: 'core',
        target_schema_digest: hash('schema'),
        symbol_kind: 'operation'
      }))
    }
  }
  const save = () =>
    writeFileSync(file('Resources/ExactModules.json'), JSON.stringify(metadata))
  save()
  return {
    report,
    file,
    output,
    exe,
    metadata,
    save,
    check: () => verifyBuild(product, output, report)
  }
}

export const repoRun = {
  GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact',
  GITHUB_REF: 'refs/heads/timeline',
  GITHUB_RUN_ID: '4123456',
  GITHUB_RUN_ATTEMPT: '3',
  GITHUB_SHA: 'b'.repeat(40)
}

export const builds = {
  first: 'fcfb9348-69da-42b4-9ff1-8e833829085a',
  second: '2e5aa2f1-faf2-45e6-b854-e822438b3009'
}
export const fromBuild = (report, slot) => ({
  ...report,
  buildId: builds[slot]
})

export const sampleReport = (t, product) => {
  const dir = scratch(t)
  if (product === 'notes') stageNotes(dir)
  else stageConnected(dir)
  const toolchain = {
    exact: 'c'.repeat(40),
    sdk: 'SDK',
    node: 'Node',
    xcode: 'Xcode',
    swift: 'Swift',
    mac: 'Darwin',
    rust: 'Rust',
    cargo: 'Cargo',
    bun: 'Bun',
    esbuild: 'esbuild',
    typescript: 'TypeScript',
    standardLock: hash('std'),
    cargoLock: hash('rust'),
    bunLock: hash('bun'),
    pnpmLock: hash('pnpm'),
    typescriptDigest: hash('ts'),
    esbuildDigest: hash('es')
  }
  const record = {
    product,
    commit: repoRun.GITHUB_SHA,
    toolchain,
    inputs: manifest(dir),
    payload: productFiles(t, product).check(),
    symbolUuid: '593644CF-69CC-3ED0-A18D-851D2F25507F',
    symbols: hash('symbols')
  }
  return { ...record, digest: proofDigest(record) }
}

export const iosPair = t => {
  const { toolchain, symbolUuid } = sampleReport(t, 'todos')
  const executable = 'Connected Todos'
  const payload = [
    executable,
    'Info.plist',
    'hello.plan',
    'app.ibc',
    'ExactModules.json',
    'PrivacyInfo.xcprivacy',
    'Assets.car'
  ].map(file => ({
    file,
    mode: file === executable ? 0o755 : 0o644,
    size: 10,
    sha256: hash(file)
  }))
  const build = {
    id: apps.todos.id,
    executable,
    uuid: symbolUuid,
    toolchain: {
      ...toolchain,
      deviceSdk: '23A10',
      exact: 'c4ad19469dad4a860ec2389223e894a86c683187'
    },
    inputs: {
      source: hash('source'),
      inputs: hash('files'),
      icon: hash('icon'),
      privacy: hash('PrivacyInfo.xcprivacy'),
      plan: hash('classification')
    },
    linkedPlan: hash('hello.plan'),
    payload
  }
  return ['first', 'second'].map(slot => ({
    run: runInfo(repoRun, slot, repoRun.GITHUB_SHA),
    commit: repoRun.GITHUB_SHA,
    kind: 'unsigned-ios-rehearsal',
    distributable: false,
    runner: hash(slot),
    buildId: builds[slot],
    approval: hash('approval' + slot),
    symbols: hash('symbols' + slot),
    build: structuredClone(build),
    digest: hash(JSON.stringify(build))
  }))
}

export const noteProbes = () => {
  const labels =
    'read-only compact first-save upgrade resume skipped future foreign ordinary-revision create trash restore'.split(
      ' '
    )
  const sizes = [3, 9, 8, 8, 5, 8, 3, 3, 3, 9, 5, 9]
  return labels.map((label, i) => ({ label, steps: sizes[i] }))
}
