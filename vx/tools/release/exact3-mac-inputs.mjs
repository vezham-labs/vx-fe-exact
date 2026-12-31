import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

import {
  releaseApps as apps,
  digest,
  verifyLinkerStamp
} from '../native-kit/exact3-payload.mjs'
import {
  stageConnected,
  stageCrm,
  stageNotes
} from '../native-kit/exact3-stage.mjs'
import { copyForRecovery, stageInputs } from '../native-kit/exact3-work.mjs'
import { env } from '../native-kit/exact3.mjs'
import { openRollback } from './exact3-archive.mjs'

export const workspace = resolve(import.meta.dirname, '../../..')
export const exact = env.EXACT_ROOT
export const command = (program, ...args) =>
  execFileSync(program, args, { env, encoding: 'utf8' }).trim()
export const revision = dir => {
  const git = (...args) => command('git', '-C', dir, ...args)
  assert.equal(git('status', '--porcelain'), '', 'Use a clean checkout: ' + dir)
  return git('rev-parse', 'HEAD')
}

export const versions = () => {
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

export const verifyApp = (product, bundle) => {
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

export const stage = (product, source) => {
  if (product === 'todos') stageConnected(source)
  else if (product === 'crm') stageCrm(source, 'macos')
  else stageNotes(source)
  return stageInputs(source)
}

export const retained = (
  product,
  archive,
  folder,
  originalApi = env.TODO_API_BIN
) => {
  const current = {
    inputs: stage(product, join(folder, 'source')),
    toolchain: versions(),
    restore: digest(
      product === 'todos'
        ? join(env.TODO_RESTORE_MAC, 'Contents/MacOS/Connected Todos')
        : join(env.NOTES_MAC_APP, 'Contents/MacOS/Vezham Notes')
    ),
    api: product === 'todos' ? digest(originalApi) : undefined
  }
  const { bundle, proof } = openRollback(archive, product, current)
  const path = payload(product, folder)
  copyForRecovery(bundle, path, proof.payload)
  verifyApp(product, path)
  return proof
}

export const payload = (product, folder) =>
  join(folder, 'payload', apps[product].executable + '.app')
