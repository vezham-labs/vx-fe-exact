import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

import { cli, env } from '../../../../vx/tools/native/exact3.mjs'
import { stage } from './source.mjs'

export const overlayTools = dir => {
  const tools = join(dir, 'tools')
  mkdirSync(join(tools, 'bin'), { recursive: true })
  for (const name of ['lib', 'bin/esbuild'])
    symlinkSync(
      realpathSync(join(env.EXACT_TS_TOOLS_DIR, name)),
      join(tools, name)
    )
  symlinkSync(
    realpathSync(join(env.EXACT_ROOT, 'target/debug/exact-ts-build')),
    join(tools, 'bin/exact-ts-build')
  )
  env.EXACT_TS_TOOLS_DIR = tools
}

export const compileMobile = (base, name, target, files) => {
  assert(['ios', 'android'].includes(target))
  assert.deepEqual(Object.keys(JSON.parse(files['app.json']).host), [target])
  const dir = join(base, name)
  stage(dir, files)
  const out = join(base, name + '-assets')
  mkdirSync(out)

  const plan = join(out, 'app.plan'),
    ibc = join(out, 'app.ibc')
  // vx-bot/NOTE: This switch exposes the pinned CLI's cross-platform Contract compiler.
  // The explicit target selects UIKit or Android. Neither path builds an application.
  const report = execFileSync(
    cli,
    [
      '--android-tool',
      'contract',
      'build',
      join(dir, 'app.contract'),
      '--target',
      target,
      '-o',
      plan,
      '--json'
    ],
    {
      cwd: env.EXACT_ROOT,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit']
    }
  )
  assert.deepEqual(JSON.parse(report), [])
  return { dir, out, plan, ibc }
}
