import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { stageNativeUI } from '../../../../vx/tools/native/exact3-stage.mjs'
import {
  env,
  invoke,
  prepareAndroidTools
} from '../../../../vx/tools/native/exact3.mjs'

const target = process.argv[2]
assert(['macos', 'ios', 'android'].includes(target))
const root = import.meta.dirname
const temp = realpathSync(process.env.VX_CRM_OUTPUT || tmpdir())
const dir = mkdtempSync(join(temp, 'crm-' + target + '-'))
console.log('Stage', dir)
const config = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
config.host = { [target]: config.host[target] }
writeFileSync(join(dir, 'app.json'), JSON.stringify(config))
stageNativeUI(dir, target)
const mod = 'modules/crm-store'
const android = target === 'android'
mkdirSync(join(dir, mod, android ? 'android' : 'apple'), { recursive: true })
for (const file of [
  'app.contract',
  mod + '/module.contract',
  mod + (android ? '/android/CrmStore.kt' : '/apple/CrmStore.swift')
])
  copyFileSync(join(root, file), join(dir, file))
const file = readFileSync(join(root, 'app.ts'), 'utf8')
assert.equal(file.split('@vx/crm/connected').length, 2)
writeFileSync(
  join(dir, 'app.ts'),
  file.replace('@vx/crm/connected', './connected')
)
const shared = resolve(root, '../../../../packages/vx/products/crm/src')
mkdirSync(join(dir, 'generated'))
for (const name of ['connected.ts', 'generated/contacts.generated.ts'])
  copyFileSync(join(shared, name), join(dir, name))
if (android) {
  const tools = mkdtempSync(join(temp, 'crm-compiler-'))
  prepareAndroidTools(tools)
  process.on('exit', () => rmSync(tools, { recursive: true, force: true }))
}
const { result } = invoke(dir, 'check', 'check', target, '--strict')
assert(result.ok && result.errors === 0 && !result.holes.length)
console.log('PASS', target, 'strict check')
if (process.argv[3] === 'check' || android) process.exit(0)
let app
if (target === 'macos') {
  invoke(dir, 'build', 'build', 'macos')
  const base = join(dir, '.exact/build/macos')
  const names = readdirSync(base).filter(n => n.endsWith('.app'))
  assert.equal(names.length, 1)
  app = join(base, names[0])
} else {
  const plan = invoke(
    dir,
    'plan',
    'build',
    'ios',
    '--sdk',
    'simulator',
    '--plan'
  ).result
  assert(plan.sdk === 'simulator' && !plan.distributable && plan.module_link)
  const products = join(dir, 'ios-products')
  mkdirSync(products)
  const report = JSON.parse(
    execFileSync(
      'target/debug/exact-apple-tool',
      [
        'build',
        'simulator',
        'core',
        '--manifest-id',
        '--app',
        join(dir, 'app.contract')
      ],
      {
        cwd: env.EXACT_ROOT,
        env: { ...env, EXACT_HOURLY_PRODUCTS: products },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit']
      }
    )
  )
  assert.equal(report.verdict, 'pass')
  assert.equal(report.result.identifier, config.app.id)
  app = realpathSync(report.result.bundle)
  assert(app.startsWith(products + '/'))
}
execFileSync('codesign', ['--verify', '--strict', '--deep', app])
console.log('PASS', target, 'app', app)
if (target === 'macos' && process.argv[3] === 'test') {
  try {
    execFileSync(process.execPath, [resolve(root, '../../lab/mac.mjs'), app], {
      stdio: 'inherit'
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
