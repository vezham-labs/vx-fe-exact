import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { stageUsingLauncher } from '../../../apps-internals/native-go/tools/stock.mjs'
import { copyLabRunner } from './lab-runner-files.mjs'
import { standaloneProject, suiteName } from './stock-project.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: root, encoding: 'utf8', ...opts })?.trim()
const sha = path =>
  createHash('sha256').update(readFileSync(path)).digest('hex')
const repo = 'vezham-labs/vx-fe-exact'
export const projectFor = name => {
  if (name !== 'native-go') {
    const { bundle, exact: pin } = standaloneProject(name)
    const dir = join(root, 'apps', name)
    assert.equal(read(join(dir, 'app.json')).host.android.minimumOS, '12')
    return { name, dir, bundle, pin }
  }
  const dir = join(root, 'apps-internals', name)
  const { exact: pin } = standaloneProject('todos-native')
  const manifest = read(join(dir, 'app.json'))
  assert.equal(manifest.id, 'app.vezham.native.go')
  assert.equal(manifest.app.id, manifest.id)
  assert.equal(
    readFileSync(join(dir, 'exact2.mjs'), 'utf8').match(
      /^const commit = "([a-f0-9]{40})";/m
    )?.[1],
    pin
  )
  return { name, dir, bundle: manifest.id, pin }
}
export const verifyBuild = (metadata, project, commit, digest) => {
  assert.match(digest, /^[0-9a-f]{64}$/)
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.match(metadata.run, /^[1-9][0-9]*$/)
  assert.match(metadata.attempt, /^[1-9][0-9]*$/)
  assert.equal(metadata.project, project.name)
  assert.equal(metadata.bundle, project.bundle)
  assert.equal(metadata.exact, project.pin)
  assert.equal(metadata.commit, commit)
  assert.equal(metadata.abi, 'arm64-v8a')
  assert.equal(metadata.sha256, digest)
  assert.equal(metadata.trust, 'development')
}
export const androidEvidence = (
  project,
  result,
  installedDigest,
  expectedDigest
) => {
  const name = suiteName(project.name)
  assert.match(expectedDigest, /^[a-f0-9]{64}$/)
  assert.equal(
    installedDigest,
    expectedDigest,
    'Installed APK differs from the reviewed artifact'
  )
  assert.equal(
    result.passed,
    1,
    'Exact must run and pass the expected Android test'
  )
  assert.equal(result.failed, 0)
  assert.equal(result.skipped, 0)
  assert.equal(result.cached ?? 0, 0)
  assert.equal(result.results.length, 1)
  const [test] = result.results
  assert.equal(test.name, name)
  assert.deepEqual(test.failures, [])
  assert(!test.skipped && !test.cached)
  return { test: name, installedSHA256: installedDigest }
}

export const installedAPK = output => {
  const match = /^package:(\/data\/app\/[a-zA-Z0-9~_./+=-]+\/base\.apk)$/.exec(
    output
  )
  assert(
    match && !match[1].includes('..'),
    'Expected one installed development APK'
  )
  return match[1]
}

const main = () => {
  const action = process.argv[2]
  const project = projectFor(
    process.argv[3] || process.env.VX_PROJECT || 'todos-native'
  )
  const { dir, name, bundle, pin } = project
  if (action === 'pin') {
    console.log('exact=' + pin)
    return
  }
  const commit = run('git', ['rev-parse', 'HEAD'])
  if (action === 'ci') {
    assert.equal(
      run('git', ['status', '--porcelain']),
      '',
      'Commit local changes before dispatch'
    )
    assert.equal(
      run('gh', [
        'api',
        'repos/' + repo + '/branches/timeline',
        '--jq',
        '.commit.sha'
      ]),
      commit,
      'Publish the reviewed revision first'
    )
    run(
      'gh',
      [
        'workflow',
        'run',
        'native-android.yml',
        '-R',
        repo,
        '--ref',
        'timeline',
        '-f',
        'commit=' + commit,
        '-f',
        'project=' + name
      ],
      { stdio: 'inherit' }
    )
    return
  }
  const env = { ...process.env, EXACT_FEEDBACK: '0' }
  const cli = (args, options = {}, output) => {
    if (name !== 'native-go')
      return run('./exact2.mjs', args, { env, cwd: dir, ...options })
    mkdirSync(join(dir, '.exact'), { recursive: true })
    const temp = mkdtempSync(join(dir, '.exact', 'stock-work-'))
    try {
      const source = join(temp, 'native-go')
      stageUsingLauncher(source)
      const exact = env.EXACT || join(dir, '.exact/checkout')
      const result = run('./exact2.mjs', args, {
        env: { ...env, EXACT: exact },
        cwd: source,
        ...options
      })
      if (output) {
        const built = JSON.parse(result)
        copyFileSync(resolve(source, built.path), output)
        return JSON.stringify({ ...built, path: output })
      }
      return result
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
  if (action === 'build') {
    assert.equal(
      process.env.GITHUB_ACTIONS,
      'true',
      'Use the central Android workflow'
    )
    assert.equal(process.env.GITHUB_SHA, commit)
    assert.equal(
      run('git', ['-C', process.env.EXACT, 'rev-parse', 'HEAD']),
      pin
    )
    const out = join(process.env.RUNNER_TEMP, 'android-kit')
    mkdirSync(out)
    const apk = join(out, name + '.apk')
    const result = JSON.parse(
      cli(
        ['android', '--no-install', '--json'],
        {
          stdio: ['ignore', 'pipe', 'inherit']
        },
        apk
      )
    )
    assert.equal(result.target, 'android')
    assert.equal(result.trust, 'development')
    if (name !== 'native-go') copyFileSync(resolve(dir, result.path), apk)
    run('apksigner', ['verify', '--verbose', apk], { stdio: 'inherit' })
    const info = run('aapt2', ['dump', 'badging', apk])
    assert.equal(info.match(/^package: name='([^']+)'/m)?.[1], bundle)
    assert.match(info, /^native-code:.*'arm64-v8a'/m)
    const digest = sha(apk)
    const build = {
      project: name,
      bundle,
      exact: pin,
      commit,
      trust: result.trust,
      abi: 'arm64-v8a',
      sha256: digest,
      run: process.env.GITHUB_RUN_ID,
      attempt: process.env.GITHUB_RUN_ATTEMPT
    }
    verifyBuild(build, project, commit, digest)
    if (name !== 'native-go') {
      const suite = cli([
        'contract',
        'test',
        join(dir, 'app.test.contract'),
        '--app',
        dir
      ])
      build.scenario = suiteName(name)
      assert.equal(JSON.parse(suite).tests[0].name, build.scenario)
      const file = join(out, 'suite.json')
      writeFileSync(file, suite + '\n', { flag: 'wx' })
      build.suiteSHA256 = sha(file)
      copyLabRunner(out, ['portable-android', 'simulator'])
    }
    writeFileSync(
      join(out, 'build.json'),
      JSON.stringify(build, null, 2) + '\n'
    )
    writeFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      digest +
        '  ' +
        name +
        '.apk\n' +
        (name === 'native-go'
          ? ''
          : '\n' + sha(join(out, 'build.json')) + '  build.json\n'),
      { flag: 'a' }
    )
    return
  }
  assert(['test', 'open'].includes(action))
  assert(env.ANDROID_SERIAL, 'Choose one dedicated device with ANDROID_SERIAL')
  assert(
    env.VX_ANDROID_KIT && env.VX_ANDROID_SHA256,
    'Set the downloaded kit path and trusted Actions APK digest'
  )
  const kit = resolve(env.VX_ANDROID_KIT)
  const apk = join(kit, name + '.apk')
  const build = read(join(kit, 'build.json'))
  verifyBuild(build, project, commit, env.VX_ANDROID_SHA256)
  assert.equal(sha(apk), build.sha256, 'APK digest mismatch')
  const adb = (...args) => run('adb', ['-s', env.ANDROID_SERIAL, ...args])
  assert.equal(adb('get-state'), 'device')
  const prop = key => adb('shell', 'getprop', key)
  assert(
    Number(prop('ro.build.version.sdk')) >= 31,
    'Requires Android 12 or above'
  )
  assert(
    prop('ro.product.cpu.abilist').split(',').includes(build.abi),
    'Requires arm64 Android'
  )
  const emulator =
    env.ANDROID_SERIAL.startsWith('emulator-') ||
    prop('ro.kernel.qemu') === '1' ||
    prop('ro.boot.qemu') === '1'
  if (name === 'notes-native')
    assert(emulator, 'Use the dedicated Notes emulator')
  if (action === 'open') {
    assert.match(adb('install', '-r', apk), /Success/)
    const component = adb(
      'shell',
      'cmd',
      'package',
      'resolve-activity',
      '--brief',
      bundle
    )
      .split('\n')
      .at(-1)
    assert(component.startsWith(bundle + '/'))
    console.log(adb('shell', 'am', 'start', '-W', '-n', component))
    return
  }
  const check = env.EXACT || join(dir, '.exact/checkout')
  assert.equal(run('git', ['-C', check, 'rev-parse', 'HEAD']), pin)
  assert.equal(
    run('git', ['status', '--porcelain']),
    '',
    'Use a clean checkout of the tested revision'
  )
  for (const key of Object.keys(env))
    if (key.startsWith('EXACT_') && key !== 'EXACT_FEEDBACK') delete env[key]
  env.EXACT_ANDROID_BIN = apk
  const result = JSON.parse(
    cli(['test', 'android', 'app.test.contract', '--json', '--no-cache'], {
      stdio: ['ignore', 'pipe', 'inherit']
    })
  )
  const installed = installedAPK(adb('shell', 'pm', 'path', bundle))
  const checksum = adb('shell', 'sha256sum', installed).split(/\s+/)[0]
  const evidence = androidEvidence(project, result, checksum, build.sha256)
  const output = join(dir, 'dist/android')
  mkdirSync(output, { recursive: true })
  writeFileSync(
    join(output, 'passed-' + build.run + '-' + Date.now() + '.json'),
    JSON.stringify(
      {
        ...build,
        ...evidence,
        deviceKind: emulator ? 'emulator' : 'unconfirmed',
        model: prop('ro.product.model'),
        api: prop('ro.build.version.sdk'),
        passedAt: new Date().toISOString()
      },
      null,
      2
    ) + '\n',
    { flag: 'wx' }
  )
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main()
