import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { exact } from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  artifactDigest,
  artifactTree,
  digest
} from '../../../../vx/tools/native-kit/testing/ios-artifact.mjs'
import {
  iosId,
  observerId,
  observerProject,
  patchApple
} from './ios-overlay.mjs'
import { overlayTools } from './mobile.mjs'
import { pilotSources, stage } from './source.mjs'

const workspace = resolve(import.meta.dirname, '../../../..')
const root = env.EXACT_ROOT

const options = {
  cwd: root,
  env,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit']
}

export const buildSimulator = (work, provenance) => {
  const temp = mkdtempSync(join(work, 'vx-ios-'))
  const out = join(work, 'exact3-kit')
  const observer = join(temp, 'observer')
  const buildObserver = () => {
    observerProject(join(workspace, 'vx/tools/native/ios-draft'), observer)
    execFileSync(
      '/usr/bin/xcodebuild',
      [
        'build-for-testing',
        '-scheme',
        'Observe',
        '-project',
        join(observer, 'Observe.xcodeproj'),
        '-destination',
        'generic/platform=iOS Simulator',
        '-configuration',
        'Release',
        '-derivedDataPath',
        join(temp, 'derived'),
        'ARCHS=arm64',
        'ONLY_ACTIVE_ARCH=YES'
      ],
      { ...options, stdio: 'inherit' }
    )
    const products = join(temp, 'derived/Build/Products')
    const specs = readdirSync(products).filter(name =>
      /^Observe_iphonesimulator[\d.]+-arm64\.xctestrun$/.test(name)
    )
    assert.equal(specs.length, 1)
    const runner = join(products, 'Release-iphonesimulator/Observe-Runner.app')
    assert.equal(plist(runner).CFBundleIdentifier, observerId + '.xctrunner')
    const plugin = join(runner, 'PlugIns/Observe.xctest/Observe')
    platform(runner, true)
    const clean = join(temp, 'Products')
    mkdirSync(join(clean, 'Release-iphonesimulator'), { recursive: true })
    for (const name of [specs[0], 'Release-iphonesimulator/Observe-Runner.app'])
      cpSync(join(products, name), join(clean, name), {
        recursive: true,
        force: false,
        errorOnExist: true
      })
    assert.equal(
      digest(join(clean, specs[0])),
      digest(join(products, specs[0]))
    )
    assert.deepEqual(
      artifactTree(join(clean, 'Release-iphonesimulator/Observe-Runner.app')),
      artifactTree(runner)
    )
    return { observer: pack(clean, 'observer.zip'), plugin: digest(plugin) }
  }
  const plist = app =>
    JSON.parse(
      execFileSync(
        '/usr/bin/plutil',
        ['-convert', 'json', '-o', '-', join(app, 'Info.plist')],
        options
      )
    )
  // vx-bot/NOTE: Only the two fixed executable names in the trusted build directories
  // are passed to Xcode. Neither the test spec nor the app manifest can choose a tool path.
  const platform = (cwd, observer) => {
    const name = observer ? './PlugIns/Observe.xctest/Observe' : './Hello'
    assert.equal(realpathSync(join(cwd, name)), join(realpathSync(cwd), name))
    const opts = { ...options, cwd }
    assert.equal(
      execFileSync('/usr/bin/xcrun', ['lipo', '-archs', name], opts).trim(),
      'arm64'
    )
    const info = execFileSync(
      '/usr/bin/xcrun',
      ['vtool', '-show-build', name],
      opts
    )
    assert.match(info, /^\s*platform\s+IOSSIMULATOR\s*$/m)
    if (provenance.sdk)
      assert.equal(info.match(/^\s*sdk\s+([\d.]+)\s*$/m)?.[1], provenance.sdk)
  }
  const pack = (dir, name) => {
    const before = artifactTree(dir)
    const output = join(out, name)
    execFileSync(
      '/usr/bin/ditto',
      ['-c', '-k', '--keepParent', '--norsrc', dir, output],
      options
    )
    assert.deepEqual(artifactTree(dir), before)
    return {
      sha256: digest(output),
      files: artifactDigest(dir)
    }
  }
  const host = () => {
    const input = join(temp, 'notes')
    stage(input, pilotSources('ios').notes)
    const product = join(temp, 'publication')
    const driver = join(root, 'target/debug/vx-ios')
    execFileSync(driver, [input, product], { ...options, stdio: 'inherit' })
    const app = join(product, 'Hello.app')
    const info = plist(app)
    assert.equal(info.CFBundleIdentifier, iosId)
    assert.equal(info.MinimumOSVersion, '17.0')
    assert.deepEqual(info.UIDeviceFamily, [1, 2])
    assert.equal(info.CFBundleExecutable, 'Hello')
    const binary = join(app, 'Hello')
    platform(app, false)
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', app], options)
    assert(readFileSync(binary).includes('VX_GO_LAUNCH_KEY'))
    for (const [name, header] of [
      ['hello.plan', 'EXPL'],
      ['app.ibc', 'IBC0']
    ])
      assert.equal(
        readFileSync(join(app, name)).toString('ascii', 0, 4),
        header
      )
    return { simulator: pack(app, 'simulator.zip'), executable: digest(binary) }
  }

  mkdirSync(out)
  overlayTools(temp)
  const tests = buildObserver()
  patchApple(join(root, 'apple'))
  execFileSync(
    'cargo',
    [
      'build',
      '--locked',
      '--offline',
      '--config',
      'profile.dev.package."*".opt-level=0',
      '-p',
      'exact-apple-tool',
      '--bin',
      'vx-ios'
    ],
    {
      ...options,
      env: { ...env, CARGO_PROFILE_DEV_DEBUG: '0' },
      stdio: 'inherit'
    }
  )
  const receipt = {
    format: 1,
    bundle: iosId,
    engine: exact,
    target: 'aarch64-apple-ios-sim',
    ...provenance,
    ...tests,
    ...host()
  }
  const record = join(out, 'build.json')
  writeFileSync(record, JSON.stringify(receipt) + '\n', { flag: 'wx' })
  console.log('Native Go simulator receipt', digest(record))
}
