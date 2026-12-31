import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import {
  checkControls,
  localWebSite,
  stageNotes
} from '../../../vx/tools/native-kit/exact3-stage.mjs'
import { cli, env, invoke } from '../../../vx/tools/native-kit/exact3.mjs'

const target = process.argv[2]
assert(target === 'web' || target === 'macos')
const web = target === 'web'
const source = import.meta.dirname
const root = resolve(source, '../../..')
const dir = resolve(source, '../target/exact3', target)
const measure = web && process.argv[3] === '--measure'
assert.equal(process.argv.length, measure ? 4 : 3)
const report = join(dir, 'performance.json')
if (measure) rmSync(report, { force: true })
stageNotes(dir, target, env)
assert.equal(invoke(dir, 'check', 'check', target).result.ok, true)
if (web) {
  const site = localWebSite(dir)
  execFileSync(cli, ['--static-web', 'build', '.', '--out', site], {
    env,
    cwd: dir,
    stdio: 'inherit'
  })
  if (measure) {
    const { measureWeb } = await import('./measure-web.mjs')
    const data = await measureWeb(site, root, env.EXACT_ROOT)
    writeFileSync(report, JSON.stringify(data, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600
    })
    console.log('PASS verified Exact 3 web samples', report)
  } else {
    checkControls(source, dir, target, invoke)
    const { webTest } = await import('./web-test.mjs')
    await webTest(site)
  }
} else {
  const { macTest } = await import('./mac-test.mjs')
  const { result } = invoke(dir, 'build', 'build', 'macos')
  assert.equal(result.flavor, 'development')
  assert.equal(result.distributable, false)
  assert.equal(
    realpathSync(result.bundle),
    join(realpathSync(dir), '.exact/build/macos/VezhamNotes.app')
  )
  checkControls(source, dir, target, invoke)
  await macTest(result.bundle)
}
