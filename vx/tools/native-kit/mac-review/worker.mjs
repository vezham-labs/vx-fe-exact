import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const sha = data => createHash('sha256').update(data).digest('hex')
const run = (file, args, options = {}) =>
  execFileSync(file, args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    ...options
  }).trim()

// vx-bot/NOTE: The mini receives this module with one private job appended. Never import the product or run package scripts here.
export const build = ({ info, files, suite, prepare, endpoint, pin }) => {
  const upload = (path, body) =>
    run(
      '/usr/bin/curl',
      [
        '--disable',
        '--noproxy',
        '*',
        '-fsSk',
        '--pinnedpubkey',
        pin,
        '--max-time',
        '120',
        '-X',
        'POST',
        '--data-binary',
        '@-',
        endpoint + '/' + path
      ],
      { input: body }
    )
  const status = message => {
    console.log(message)
    upload('status', message)
  }
  const root = join(homedir(), '.local/share/vezham')
  const cache = join(root, 'mac-review', info.sdk)
  const lock = join(root, 'mac-review', 'active')
  let locked = false
  try {
    process.umask(0o077)
    assert.equal(process.platform, 'darwin')
    assert.equal(process.arch, 'arm64')
    assert.match(info.sdk, /^[a-f0-9]{40}$/)
    mkdirSync(cache, { recursive: true })
    try {
      mkdirSync(lock)
      locked = true
    } catch {
      throw Error('Another mini review holds ' + lock)
    }
    const chains = join(root, 'toolchains')
    const installed = readdirSync(chains).filter(
      k =>
        /^exact3-[a-f0-9]+$/.test(k) &&
        existsSync(join(chains, k, 'tools/cargo'))
    )
    assert(
      installed.length === 1,
      'Expected a single provisioned Vezham Rust toolchain'
    )
    const tools = join(chains, installed[0])
    const sdk = join(cache, 'sdk')
    const ts = join(cache, 'ts-tools')
    const env = {
      HOME: homedir(),
      TMPDIR: process.env.TMPDIR,
      USER: process.env.USER,
      LANG: 'en_US.UTF-8',
      PATH: [
        join(sdk, 'target/debug'),
        join(ts, 'bin'),
        join(tools, 'tools'),
        dirname(process.execPath),
        '/usr/bin',
        '/bin',
        '/usr/sbin',
        '/sbin'
      ].join(':'),
      VXTOOLS: tools,
      RUSTUP_HOME: join(tools, 'rustup'),
      CARGO_HOME: join(tools, 'cargo'),
      RUSTUP_TOOLCHAIN: '1.100.1',
      EXACT3: sdk,
      EXACT_ROOT: sdk,
      EXACT_FEEDBACK: '0',
      EXACT_TS_TOOLS_DIR: ts,
      CARGO_BUILD_JOBS: '2',
      CARGO_INCREMENTAL: '0',
      CARGO_PROFILE_HOST_DEV_DEBUG: '0'
    }
    status('Checking the pinned SDK on the mini')
    run('/bin/bash', ['-es', '--', info.sdk], {
      env,
      input: prepare,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 1200000
    })
    const cwd = join(process.cwd(), 'app')
    for (const [key, text] of Object.entries(files)) {
      assert(/^[\w-]+(?:[/.][\w-]+)*\.(?:contract|ts|swift|json)$/.test(key))
      const file = join(cwd, key)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text, { flag: 'wx' })
    }
    const exact = (...args) => {
      const result = JSON.parse(
        run(
          '/usr/bin/nice',
          ['-n', '10', join(sdk, 'target/debug/exact'), ...args, '--json'],
          { env, cwd, timeout: 1200000, stdio: ['ignore', 'pipe', 'inherit'] }
        )
      )
      assert.equal(result.verdict, 'pass')
      assert.deepEqual(result.findings, [])
      return result.result
    }
    status('Running strict macOS check and Contract tests')
    const check = exact('check', 'macos', '--strict')
    assert(check.ok && check.errors === 0)
    assert.deepEqual(check.holes, [])
    const { tests } = exact('test', suite, '--target', 'macos')
    assert.deepEqual(
      tests.map(t => t.name),
      info.tests
    )
    for (const t of tests) {
      assert.equal(t.platform, 'macos')
      assert.deepEqual(t.failures, [])
      assert(t.checkpoint && t.inputs.length)
    }
    status('Building the AppKit app on the mini')
    exact('build', 'macos')
    const out = join(cwd, '.exact/build/macos')
    const bundles = readdirSync(out).filter(name => name.endsWith('.app'))
    assert.equal(bundles.length, 1)
    const app = join(out, bundles[0])
    run('/usr/bin/codesign', ['--verify', '--strict', '--deep', app])
    const plist = field =>
      run('/usr/bin/plutil', [
        '-extract',
        field,
        'raw',
        '-o',
        '-',
        join(app, 'Contents/Info.plist')
      ])
    assert.equal(plist('CFBundleIdentifier'), info.id)
    const exe = join(app, 'Contents/MacOS', plist('CFBundleExecutable'))
    run('/usr/bin/lipo', ['-verify_arch', 'arm64', exe])
    run('/usr/bin/ditto', [
      '-c',
      '-k',
      '--keepParent',
      '--norsrc',
      app,
      'review.zip'
    ])
    const zip = readFileSync('review.zip')
    const report = {
      info,
      archive: sha(zip),
      executable: sha(readFileSync(exe))
    }
    status('Returning the verified Mac app')
    upload('report', JSON.stringify(report))
    upload('archive', zip)
    console.log('Returned', info.product, report.archive)
  } catch (error) {
    const message = error.message.includes('curl')
      ? 'Transfer failed'
      : error.message.slice(0, 400)
    console.error(message, error.stdout?.slice(-900))
    try {
      upload('error', message)
    } catch {
      console.error('Could not return the failure to the review Mac')
    }
    process.exitCode = 1
  } finally {
    if (locked) rmdirSync(lock)
  }
}
