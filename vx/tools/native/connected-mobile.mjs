import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '../../..')
const repo = 'vezham-labs/vx-fe-exact'
const read = f => readFileSync(f, 'utf8')
const json = f => JSON.parse(read(f))
const run = (file, args, cwd = root) =>
  execFileSync(file, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 16 * 1024 * 1024
  }).trim()
export const exact = json(join(root, 'vx/tools/native/ios-projects.json'))[
  'todos-native'
].exact
export const port = 48786
const origin = 'http://127.0.0.1:' + port
const cfg = {
  todos: {
    files: [
      'connected.ts',
      'lab-session.ts',
      'generated/workspace.generated.ts'
    ],
    db: 'connected.db'
  },
  reminders: { files: ['index.ts', 'workspace.ts'], db: 'shared-reminders.db' }
}
const validate = (product, platform) => {
  assert(Object.hasOwn(cfg, product), 'Unknown connected product')
  assert(['ios', 'android'].includes(platform), 'Simulator or emulator only')
  assert.match(exact, /^[a-f0-9]{40}$/)
  return 'app.vezham.' + product + '.lab'
}
export const inputs = (product, platform) => {
  const bundle = validate(product, platform)
  const app = join(root, 'apps', product + '-native')
  const source = join(app, 'connected')
  const manifest = json(join(source, 'app.json'))
  const base = json(join(app, 'app.json'))
  assert.equal(base.id, 'app.vezham.' + product)
  assert.equal(manifest.id, bundle)
  assert.equal(manifest.app.id, bundle)
  assert.equal(manifest.typescript.placement, 'worker')
  assert.equal(
    base.host[platform].minimumOS,
    platform === 'ios' ? '17.0' : '12'
  )
  if (platform === 'ios')
    assert.deepEqual(base.host.ios.deviceFamily, ['iphone', 'ipad'])
  manifest.host = { [platform]: base.host[platform] }
  if (platform === 'ios') manifest.deploy = { store: { ios: '0' } }
  else delete manifest.deploy
  const launcher = read(join(app, 'exact.mjs'))
  assert.equal(launcher.match(/^const commit = "([a-f0-9]{40})";/m)?.[1], exact)
  const marker = 'name: "' + product + '-native"'
  assert.equal(launcher.split(marker).length, 2)
  const adapter = read(join(source, 'app.ts.template'))
  assert.equal(adapter.split('LAB_ORIGIN').length, 2)
  assert(adapter.includes("export const appId = '" + bundle + "'"))
  assert(
    adapter.includes("const database = 'app:/data/" + cfg[product].db + "'")
  )
  const files = {
    'app.contract': read(join(source, 'app.contract')),
    'app.ts': adapter.replace('LAB_ORIGIN', origin),
    'app.json': JSON.stringify(manifest, null, 2) + '\n',
    'exact.mjs': launcher.replace(marker, 'name: "' + product + '-connected"')
  }
  for (const file of cfg[product].files)
    files[file] = read(join(root, 'packages/vx/products', product, 'src', file))
  return {
    files,
    bundle,
    sourceHash: createHash('sha256').update(JSON.stringify(files)).digest('hex')
  }
}
export const stage = (dir, product, platform) => {
  const spec = inputs(product, platform)
  mkdirSync(dir, { recursive: true })
  for (const [name, body] of Object.entries(spec.files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), body, {
      flag: 'wx',
      mode: name === 'exact.mjs' ? 0o700 : 0o600
    })
  }
  return spec
}
const build = (product, platform) => {
  const {
    GITHUB_SHA: commit,
    GITHUB_RUN_ID: runId,
    GITHUB_RUN_ATTEMPT: attempt,
    EXACT,
    RUNNER_TEMP: temp
  } = process.env
  assert.equal(process.env.GITHUB_REPOSITORY, repo)
  assert.equal(process.env.GITHUB_REF, 'refs/heads/timeline')
  assert.equal(process.env.GITHUB_ACTIONS, 'true')
  assert.equal(run('git', ['rev-parse', 'HEAD']), commit)
  assert.equal(run('git', ['rev-parse', 'HEAD'], EXACT), exact)
  validate(product, platform)
  const dir = join(temp, product + '-connected')
  const { bundle, sourceHash } = stage(dir, product, platform)
  run(
    './exact.mjs',
    ['contract', 'types', 'app.contract', '-o', 'app.contract.d.ts'],
    dir
  )
  const info = JSON.parse(
    run('./exact.mjs', [platform, '--no-install', '--json'], dir)
  )
  assert.equal(info.target, platform === 'ios' ? 'ios-simulator' : 'android')
  assert.equal(info.trust, 'development')
  const built = realpathSync(resolve(dir, info.path))
  const dest = join(temp, 'connected-kit')
  mkdirSync(dest)
  const file = product + (platform === 'ios' ? '.zip' : '.apk')
  const kit = join(dest, file)
  if (platform === 'ios') {
    assert(built.endsWith('.app'))
    const plist = key =>
      run('/usr/libexec/PlistBuddy', [
        '-c',
        'Print :' + key,
        join(built, 'Info.plist')
      ])
    assert.equal(plist('CFBundleIdentifier'), bundle)
    assert.equal(plist('DTPlatformName'), 'iphonesimulator')
    const exe = join(built, plist('CFBundleExecutable'))
    assert.match(
      run('xcrun', ['vtool', '-show-build', exe]),
      /platform +IOSSIMULATOR/
    )
    run('codesign', ['--verify', '--deep', '--strict', built])
    run('ditto', ['-c', '-k', '--norsrc', '--keepParent', built, kit])
  } else {
    run('apksigner', ['verify', '--verbose', built])
    const info = run('aapt2', ['dump', 'badging', built])
    assert.equal(info.match(/^package: name='([^']+)'/m)?.[1], bundle)
    assert.match(info, /^native-code:.*'arm64-v8a'/m)
    copyFileSync(built, kit)
  }
  const sha256 = createHash('sha256').update(readFileSync(kit)).digest('hex')
  const result = {
    product,
    platform,
    commit,
    exact,
    run: runId,
    attempt,
    bundle,
    sourceHash,
    sha256,
    file,
    port
  }
  writeFileSync(
    join(dest, 'build.json'),
    JSON.stringify(result, null, 2) + '\n'
  )
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, sha256 + '  ' + file + '\n', {
    flag: 'a'
  })
}
if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const [action, product, platform] = process.argv.slice(2)
  if (action === 'build') build(product, platform)
  else if (action === 'pin') {
    inputs(product, platform)
    console.log('exact=' + exact)
  } else {
    assert.equal(action, 'ci')
    assert(product === 'both' || Object.hasOwn(cfg, product))
    assert.equal(
      run('git', ['status', '--porcelain']),
      '',
      'Commit the build inputs first'
    )
    const sha = run('git', ['rev-parse', 'HEAD'])
    assert.equal(
      run('gh', [
        'api',
        'repos/' + repo + '/branches/timeline',
        '--jq',
        '.commit.sha'
      ]),
      sha,
      'Publish reviewed inputs on timeline first'
    )
    run('gh', [
      'workflow',
      'run',
      'native-connected.yml',
      '-R',
      repo,
      '--ref',
      'timeline',
      '-f',
      'commit=' + sha,
      '-f',
      'product=' + product
    ])
    console.log('Dispatched connected simulator builds', product, sha)
  }
}
