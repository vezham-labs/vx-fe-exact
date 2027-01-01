import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

import { invoke, prepareAndroidTools } from '../native-kit/exact3.mjs'
import { productDefinition, validateRegistry } from '../native-kit/registry.mjs'
import { stageProduct } from '../native-kit/stage-product.mjs'

const project = process.cwd()
const source = join(project, 'exact3')
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const [, , target, action = 'test'] = process.argv
assert(
  process.argv.length <= 4 && ['check', 'test', 'build', 'run'].includes(action)
)
if (action === 'run' || action === 'build') assert.equal(target, 'macos')
assert(['web', 'macos', 'ios', 'android'].includes(target))
const pkg = json(join(project, 'package.json'))
assert(pkg.private === true && pkg.name === basename(project))
assert.match(pkg.name, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-native$/)
const key = pkg.name.slice(0, -'-native'.length)
const [row] = validateRegistry([productDefinition(project, key)])
assert.equal(row.preview, 'isolated')
const test = (dir, browser = false) => {
  const suite = 'app.test.contract'
  const names = Array.from(
    read(join(dir, suite)).matchAll(/^test "([^"]+)"/gm),
    m => m[1]
  )
  assert(names.length > 0, 'Add a Contract case')
  const mode = browser ? 'browser' : 'engine'
  const args = browser ? ['web', suite] : [suite, '--target', target]
  const { file, result } = invoke(dir, mode, 'test', ...args)
  // vx-bot/NOTE: The browser records its host in the command receipt. Only engine cases report a platform per row.
  const { receipt, verb } = json(file)
  assert.equal(verb, 'test')
  assert.equal(receipt.input.target, suite)
  assert.equal(receipt.input.host, browser ? 'web' : null)
  if (!browser) assert.deepEqual(receipt.input.args.target, [target])
  assert.deepEqual(
    result.tests.map(row => row.name),
    names
  )
  for (const row of result.tests) {
    if (!browser) assert.equal(row.platform, target)
    assert.equal(row.file, suite)
    assert.deepEqual(row.failures, [])
    assert(row.checkpoint && row.inputs.length > 0)
    console.log('PASS', target, mode, row.name)
  }
}

const mac = (dir, config) => {
  invoke(dir, 'build', 'build', 'macos')
  const output = join(dir, '.exact/build/macos')
  const apps = readdirSync(output).filter(name => name.endsWith('.app'))
  assert.equal(apps.length, 1)
  const bundle = join(output, apps[0])
  execFileSync('codesign', ['--verify', '--deep', '--strict', bundle])
  const info = key =>
    execFileSync(
      'plutil',
      ['-extract', key, 'raw', '-o', '-', join(bundle, 'Contents/Info.plist')],
      { encoding: 'utf8' }
    ).trim()
  assert.equal(info('CFBundleIdentifier'), config.app.id)
  if (action !== 'test') {
    const output = join(project, 'dist/exact3/macos')
    mkdirSync(output, { recursive: true })
    assert.equal(
      realpathSync(output),
      output,
      'Refusing linked build directory'
    )
    const path = join(mkdtempSync(join(output, 'build-')), basename(bundle))
    // vx-bot/NOTE: Use ditto to preserve the signed bundle and its executable bits.
    execFileSync('ditto', [bundle, path])
    execFileSync('codesign', ['--verify', '--deep', '--strict', path])
    console.log('Built', path)
    if (action === 'run') execFileSync('open', [path])
    return
  }
  const script = json(join(source, 'macos.test.json'))
  assert(script.steps.length > 0 && script.texts.length > 0)
  const path = join(dir, 'probe.json')
  execFileSync(
    join(bundle, 'Contents/MacOS', info('CFBundleExecutable')),
    [
      '--exact-background',
      '--exact-settings-dir',
      join(dir, 'settings'),
      '--exact-probe',
      path,
      '--exact-exit-after-probe',
      '--exact-script',
      script.steps.join(';')
    ],
    { stdio: 'inherit', timeout: 60000 }
  )
  const probe = json(path)
  assert.equal(probe.script.steps, script.steps.length)
  assert.deepEqual(probe.script.missed, [])
  assert.deepEqual(probe.transport.violations, [])
  for (const text of script.texts)
    assert(probe.texts.includes(text), 'Missing ' + text)
  console.log('PASS AppKit', config.app.id, probe.script.steps, 'steps')
}

const dir = mkdtempSync(join(tmpdir(), 'vx-product-'))
try {
  const config = stageProduct(dir, row, target, project)
  if (target === 'android') prepareAndroidTools(dir)
  const { result } = invoke(dir, 'check', 'check', target, '--strict')
  assert.equal(result.ok, true)
  assert.equal(result.errors, 0)
  assert.deepEqual(result.holes, [])
  if (action === 'test') {
    test(dir)
    if (target === 'web') test(dir, true)
  }
  if (target === 'macos' && action !== 'check') mac(dir, config)
  if (action === 'check') console.log('PASS Exact 3 strict check', key, target)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
