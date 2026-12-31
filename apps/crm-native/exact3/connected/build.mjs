import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { simulatorArgs } from '../../../../vx/tools/native-kit/exact3-lab.mjs'
import {
  env,
  invoke,
  prepareAndroidTools
} from '../../../../vx/tools/native-kit/exact3.mjs'
import {
  checkStagedInputs,
  crmSimulator,
  recordIOS,
  stageCRM
} from './inputs.mjs'

const compileSimulator = (dir, products) =>
  execFileSync(
    join(env.EXACT_ROOT, 'target/debug/exact-apple-tool'),
    simulatorArgs(dir),
    {
      cwd: env.EXACT_ROOT,
      env: { ...env, EXACT_HOURLY_PRODUCTS: products },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit']
    }
  )

const target = process.argv[2]
assert(['macos', 'ios', 'android'].includes(target))
const root = import.meta.dirname
const temp = realpathSync(process.env.VX_CRM_OUTPUT || tmpdir())
const dir = mkdtempSync(join(temp, 'crm-' + target + '-'))
console.log('Stage', dir)
const android = target === 'android'
const inputs = stageCRM(dir, target)
if (android) {
  const tools = mkdtempSync(join(temp, 'crm-compiler-'))
  prepareAndroidTools(tools)
  process.on('exit', () => rmSync(tools, { recursive: true, force: true }))
}
const { result } = invoke(dir, 'check', 'check', target, '--strict')
checkStagedInputs(dir, inputs)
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
  assert.equal(realpathSync(app), app)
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
  const report = compileSimulator(dir, products)
  app = crmSimulator(products, report)
}
execFileSync('/usr/bin/codesign', ['--verify', '--strict', '--deep', app])
checkStagedInputs(dir, inputs)
if (target === 'ios') recordIOS(app, inputs)
console.log('PASS', target, 'app', app)
if (target === 'macos' && ['test', 'rollback'].includes(process.argv[3])) {
  const runner =
    process.argv[3] === 'rollback'
      ? '../../../crm-e2e/mac-service-rollback.mjs'
      : '../../lab/mac.mjs'
  try {
    execFileSync(process.execPath, [resolve(root, runner), app], {
      stdio: 'inherit'
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
