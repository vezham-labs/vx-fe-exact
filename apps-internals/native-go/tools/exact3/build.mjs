import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { previewClient } from '../pairing.mjs'
import { toolEnvironment } from '../worker.mjs'
import { overlay } from './overlay.mjs'
import { stage } from './source.mjs'
import { digest } from './transport.mjs'

const gitRoot = env.EXACT_ROOT
const get = path => JSON.parse(readFileSync(path, 'utf8'))
const tools = toolEnvironment(env)
const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, {
    env: tools,
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
    ...options
  }).trim()
const privateDir = path => {
  const info = lstatSync(path)
  assert(
    info.isDirectory() &&
      info.uid === process.getuid() &&
      (info.mode & 0o077) === 0,
    'Use a private directory for Native Go'
  )
}

// vx-bot/NOTE: Build the upstream dev template from a pinned archive. No patches,
// build products or cache writes enter the developer's Exact 3 checkout.
const prepareSource = () => {
  assert.equal(process.platform, 'darwin')
  assert.equal(process.arch, 'arm64')
  const pin = previewClient.exact
  assert.equal(run('git', ['-C', gitRoot, 'rev-parse', 'HEAD']), pin)
  const key = digest(
    JSON.stringify([
      pin,
      ...['overlay.mjs', 'Preview.swift', 'vx-preview.rs'].map(name =>
        digest(readFileSync(join(import.meta.dirname, name)))
      )
    ])
  )
  const base = resolve(
    process.env.VX_NATIVE_GO_CACHE ||
      join(import.meta.dirname, '../../target/exact3-mac', key.slice(0, 24))
  )
  mkdirSync(base, { mode: 0o700, recursive: true })
  privateDir(base)
  const root = join(realpathSync(base), 'exact3')
  if (!existsSync(root)) {
    const temp = mkdtempSync(join(base, 'stage-'))
    try {
      const tar = join(temp, 'exact.tar')
      const checkout = join(temp, 'checkout')
      mkdirSync(checkout, { mode: 0o700 })
      run('git', ['-C', gitRoot, 'archive', '--output=' + tar, pin])
      run('/usr/bin/tar', ['-xf', tar, '-C', checkout])
      overlay(checkout)
      writeFileSync(join(checkout, '.vx-source'), key, { flag: 'wx' })
      renameSync(checkout, root)
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
  privateDir(root)
  assert.equal(readFileSync(join(root, '.vx-source'), 'utf8'), key)
  return root
}

export const prepare = () => compiler(prepareSource())

const compiler = root => {
  const rustBin = join(
    tools.RUSTUP_HOME || join(tools.HOME, '.rustup'),
    'toolchains',
    '1.100.1-' + previewClient.target,
    'bin'
  )
  assert.match(run(join(rustBin, 'rustc'), ['--version']), /^rustc 1\.100\.1 /)
  assert(existsSync(join(rustBin, 'cargo')))
  const envMac = {
    ...tools,
    EXACT_ROOT: root,
    EXACT_FEEDBACK: '0',
    EXACT_TS_TOOLS_DIR:
      env.EXACT_TS_TOOLS_DIR || join(gitRoot, 'target/ts-tools'),
    // vx-bot/NOTE: Exact revalidates the full native archive on every edit when
    // RUSTUP_TOOLCHAIN is set. Use the pinned checkout's own installed tools.
    PATH: rustBin + ':' + tools.PATH,
    CARGO_NET_OFFLINE: 'true',
    CARGO_BUILD_JOBS: '2',
    CARGO_INCREMENTAL: '0',
    CARGO_PROFILE_DEV_DEBUG: '0',
    CARGO_PROFILE_RELEASE_LTO: 'false',
    CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '16',
    CARGO_PROFILE_RELEASE_OPT_LEVEL: '0',
    CARGO_PROFILE_RELEASE_DEBUG: '0'
  }
  const options = { cwd: root, env: envMac }
  run(
    'cargo',
    [
      'build',
      '--locked',
      '--offline',
      '--config',
      'profile.dev.package."*".opt-level=0',
      '--config',
      'profile.dev.package."sha2@0.10.9".opt-level=3',
      '--config',
      'profile.dev.package."sha2@0.11.3".opt-level=3',
      '-p',
      'exact-macos',
      '--bin',
      'vx-preview'
    ],
    options
  )
  const helper = join(root, 'target/debug/vx-preview')
  const template = join(root, 'target/dev-macos/dynamic/.dynamic-template')
  let key
  return (folder, files) => {
    stage(folder, files)
    const build = join(folder, '.exact/dev-macos')
    const app = join(build, 'ExactDevHost.app')
    const binary = join(app, 'Contents/MacOS/ExactDevHost')
    const actual = run(helper, [folder], {
      ...options,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 4 * 1024 * 1024
    })
    assert.equal(actual, binary)
    const report = get(join(build, 'host-decision.json'))
    const record = get(join(template, '.host-key'))
    assert.deepEqual(report.missing, [])
    assert.equal(report.target, previewClient.target)
    assert.equal(report.minimum_os, '14.0')
    assert.deepEqual(report.manifest, record.manifest)
    if (key) {
      assert.equal(
        report.action,
        'reused',
        'Restart Native Go after changing the native host'
      )
      assert.deepEqual(record, key)
    } else {
      assert(['rebuilt', 'reused'].includes(report.action))
      assert.equal(
        record.executable,
        digest(
          readFileSync(
            join(
              template,
              'ExactDevHost.template.app/Contents/MacOS/ExactDevHost'
            )
          )
        )
      )
      key = record
    }
    run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
    assert.equal(
      run('/usr/bin/plutil', [
        '-extract',
        'CFBundleIdentifier',
        'raw',
        join(app, 'Contents/Info.plist')
      ]),
      previewClient.compatibilityId
    )
    const resources = join(app, 'Contents/Resources')
    assert.deepEqual(readdirSync(resources).sort(), [
      'app.ibc',
      'app.sites',
      'plan.bin',
      'sounds.json'
    ])
    assert.deepEqual(get(join(resources, 'sounds.json')), [])
    const plan = readFileSync(join(resources, 'plan.bin'))
    const ibc = readFileSync(join(resources, 'app.ibc'))
    const sites = readFileSync(join(resources, 'app.sites'))
    assert(plan.length > 0 && ibc.length > 0)
    assert(
      sites.length >= 69 && sites.subarray(0, 4).equals(Buffer.from('XST\x01'))
    )
    assert.equal(
      sites.subarray(-32).toString('hex'),
      digest(sites.subarray(0, -32))
    )
    if (plan.subarray(0, 4).toString() === 'EXPL') {
      assert.equal(sites.subarray(4, 36).toString('hex'), digest(plan))
    } else {
      // vx-bot/NOTE: The Swift host verifies the uncompressed plan before replacing the session.
      assert(
        plan.length > 16 && plan.subarray(0, 8).equals(Buffer.from('EXACTZ1\0'))
      )
    }
    return {
      binary,
      template: key.executable,
      action: report.action,
      data: {
        version: 3,
        engine: previewClient.exact,
        plan: plan.toString('base64'),
        sites: sites.toString('base64'),
        ibc: ibc.toString('base64')
      }
    }
  }
}
