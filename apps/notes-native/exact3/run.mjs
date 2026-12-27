import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { stageNotes } from '../../../vx/tools/native/exact3-stage.mjs'
import { cli, env, invoke } from '../../../vx/tools/native/exact3.mjs'

const target = process.argv[2]
assert(target === 'web' || target === 'macos')
const web = target === 'web'
const source = import.meta.dirname
const root = resolve(source, '../../..')
const dir = resolve(source, '../target/exact3', target)
stageNotes(dir, web)
if (web) {
  const mod = 'modules/note-preview'
  execFileSync(
    join(env.EXACT_TS_TOOLS_DIR, 'bin/esbuild'),
    [
      join(source, 'preview.mjs'),
      '--bundle',
      '--format=esm',
      '--jsx=automatic',
      '--platform=browser',
      '--minify',
      '--alias:@vx/react/markdown=' +
        join(root, 'packages/vx/react/src/markdown.tsx'),
      '--outfile=' + join(dir, mod, 'web/index.mjs')
    ],
    { env, stdio: 'inherit' }
  )
}
assert.equal(invoke(dir, 'check', 'check', target).result.ok, true)
if (web) {
  const { webTest } = await import('./web-test.mjs')
  const site = join(dir, 'dist')
  execFileSync(cli, ['--static-web', 'build', '.', '--out', site], {
    env,
    cwd: dir,
    stdio: 'inherit'
  })
  await webTest(site)
} else {
  const { macTest } = await import('./mac-test.mjs')
  const { result } = invoke(dir, 'build', 'build', 'macos')
  assert.equal(result.flavor, 'development')
  assert.equal(result.distributable, false)
  assert.equal(
    realpathSync(result.bundle),
    join(realpathSync(dir), '.exact/build/macos/VezhamNotes.app')
  )
  await macTest(result.bundle)
}
