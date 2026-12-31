import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import { cli, env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { iosSites } from './ios-sites.mjs'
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
  // vx-bot/NOTE: The compiler resolves imported Contract files through
  // macOS's /var symlink. Give the entry file the same canonical root.
  const dir = join(target === 'ios' ? realpathSync(base) : base, name)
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
      ...(target === 'ios' ? ['--map'] : []),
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
  if (target === 'ios') {
    const sites = join(out, 'app.sites')
    const map = JSON.parse(readFileSync(plan + '.map.json', 'utf8'))
    writeFileSync(sites, iosSites(dir, files, readFileSync(plan), map), {
      flag: 'wx'
    })
    return { dir, out, plan, ibc, sites }
  }
  return { dir, out, plan, ibc }
}
