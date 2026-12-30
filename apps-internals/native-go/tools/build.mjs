import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

import { bundled, checkout, home, host, json, pin } from './previews.mjs'
import { previewHost } from './transport.mjs'

const destination = process.argv[2]
assert(['macos', 'ios', 'device'].includes(destination))
const device = destination === 'device'
const platform = device ? 'ios' : destination
const mac = platform === 'macos'
const sdk = mac ? 'macosx' : device ? 'iphoneos' : 'iphonesimulator'
const target = mac
  ? 'aarch64-apple-darwin'
  : device
    ? 'aarch64-apple-ios'
    : 'aarch64-apple-ios-sim'
const verb = mac ? 'mac' : 'ios'
const output = join(home, 'dist', destination)
const scratch = join(home, 'target', 'swift-' + destination)
const env = {
  ...process.env,
  EXACT_FEEDBACK: '0',
  EXACT_UPDATE_TRUST: 'development'
}
const run = (command, args, options = {}) =>
  execFileSync(command, args, {
    cwd: home,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    ...options
  })?.trim()
const cli = (...args) => run('./exact2.mjs', args)
cli('--help')
const exact = checkout()
env.EXACT = exact
const pinned = join(homedir(), '.bun-1.4.2/bin/bun')
const bun = env.BUN || (existsSync(pinned) ? pinned : 'bun')
assert.equal(run(bun, ['--version']), '1.4.2')
const embed = JSON.parse(
  cli(
    verb,
    '--embed',
    ...(mac ? [] : device ? ['--device', '--unsigned'] : ['--no-install']),
    '--json'
  )
)
assert.equal(embed.trust, 'development')
const receipt = json(join(embed.path, 'receipt.json'))
assert.equal(receipt.app.id, host.id)
assert.equal(receipt.target, target)
assert.equal(receipt.build.trust, 'development')
env.EXACT_LIB_DIR = embed.path
env.EXACT_LIB = 'native_go_apple'
const previews = join(home, 'target', 'previews-' + destination)
run(bun, ['tools/bake.mjs', platform, target, previews], { stdio: 'inherit' })
const options = [
  'build',
  '--package-path',
  'host',
  '--scratch-path',
  scratch,
  '--product',
  'NativeGo',
  '-j',
  '3',
  '-Xswiftc',
  '-gnone'
]
if (!mac) {
  const root = run('xcrun', ['--sdk', sdk, '--show-sdk-path'])
  options.push(
    '--triple',
    'arm64-apple-ios' + host.host.ios.minimumOS + (device ? '' : '-simulator'),
    '--sdk',
    root,
    '-Xcc',
    '-isysroot',
    '-Xcc',
    root,
    '-Xlinker',
    '-syslibroot',
    '-Xlinker',
    root,
    '-Xswiftc',
    '-Xclang-linker',
    '-Xswiftc',
    '-isysroot',
    '-Xswiftc',
    '-Xclang-linker',
    '-Xswiftc',
    root
  )
}
run('swift', options, { stdio: 'inherit' })
const binary = resolve(
  home,
  run('swift', [...options, '--show-bin-path']),
  'NativeGo'
)
mkdirSync(join(home, 'dist'), { recursive: true })
const kit = mkdtempSync(join(home, 'dist', destination + '-'))
try {
  const app = join(kit, 'NativeGo.app')
  const contents = mac ? join(app, 'Contents') : app
  const resources = mac ? join(contents, 'Resources') : app
  const executables = mac ? join(contents, 'MacOS') : app
  mkdirSync(executables, { recursive: true })
  mkdirSync(resources, { recursive: true })
  copyFileSync(binary, join(executables, 'NativeGo'))
  assert.match(receipt.compatibilityId, /^[a-f0-9]{32}$/)
  const client = {
    protocol: 2,
    ...(destination === 'ios' ? { labTicket: 1 } : {}),
    bundle: host.id,
    exact: pin,
    target,
    ...(env.VX_PREVIEW_HTTPS_HOST
      ? { httpsHost: previewHost(env.VX_PREVIEW_HTTPS_HOST) }
      : {}),
    compatibilityId: receipt.compatibilityId
  }
  writeFileSync(join(resources, 'PreviewClient.json'), JSON.stringify(client))
  const commit = run('git', ['rev-parse', 'HEAD'])
  const plist = {
    VXRevision: commit,
    ...(client.httpsHost
      ? {
          NSLocalNetworkUsageDescription:
            'Connect to your trusted private Native Go preview worker.'
        }
      : {}),
    CFBundleIdentifier: host.id,
    CFBundleExecutable: 'NativeGo',
    CFBundleDisplayName: host.short_name,
    CFBundleName: host.name,
    CFBundlePackageType: 'APPL',
    CFBundleVersion: '1',
    CFBundleURLTypes: [
      { CFBundleURLName: host.id, CFBundleURLSchemes: ['vxnativego'] }
    ],
    CFBundleShortVersionString: '0.1',
    ...(mac
      ? {
          LSMinimumSystemVersion: host.host.macos.minimumOS,
          NSHighResolutionCapable: true
        }
      : {
          MinimumOSVersion: host.host.ios.minimumOS,
          CFBundleSupportedPlatforms: [device ? 'iPhoneOS' : 'iPhoneSimulator'],
          DTPlatformName: sdk,
          UIDeviceFamily: [1, 2],
          LSRequiresIPhoneOS: true,
          UILaunchScreen: {},
          UIApplicationSceneManifest: {
            UIApplicationSupportsMultipleScenes: false
          }
        })
  }
  const info = join(contents, 'Info.plist')
  writeFileSync(info, JSON.stringify(plist))
  run('plutil', ['-convert', 'xml1', info])
  copyFileSync(
    join(embed.path, 'PrivacyInfo.xcprivacy'),
    join(resources, 'PrivacyInfo.xcprivacy')
  )
  for (const [key, source] of Object.entries(bundled)) {
    cpSync(join(previews, key), join(resources, 'Previews', key), {
      recursive: true
    })
    const suite = cli(
      'contract',
      'test',
      join(source, 'app.test.contract'),
      '--app',
      source
    )
    assert.equal(JSON.parse(suite).tests.length, 1)
    writeFileSync(join(kit, key + '.json'), suite)
  }
  if (!device) {
    copyFileSync(
      join(home, '../../vx/tools/native/simulator.mjs'),
      join(kit, 'simulator.mjs')
    )
    for (const name of ['verify.mjs', 'switches.mjs'])
      copyFileSync(join(home, 'tools', name), join(kit, name))
  }
  run('codesign', ['--force', '--sign', '-', '--timestamp=none', app])
  run('codesign', ['--verify', '--deep', '--strict', app])
  writeFileSync(
    join(kit, 'build.json'),
    JSON.stringify(
      {
        bundle: host.id,
        target,
        platform,
        ...(device ? { requiresPrivateSigning: true } : {}),
        commit,
        run: env.GITHUB_RUN_ID || null,
        attempt: env.GITHUB_RUN_ATTEMPT || null
      },
      null,
      2
    )
  )
  rmSync(output, { recursive: true, force: true })
  renameSync(kit, output)
  console.log('Native Go', join(output, 'NativeGo.app'))
} finally {
  rmSync(kit, { recursive: true, force: true })
}
