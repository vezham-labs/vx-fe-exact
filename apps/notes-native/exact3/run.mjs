import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { cli, env, invoke } from '../../../vx/tools/native/exact3.mjs'

const target = process.argv[2]
assert(target === 'web' || target === 'macos')
const web = target === 'web'
const source = import.meta.dirname
const root = resolve(source, '../../..')
const dir = resolve(source, '../target/exact3', target)
const stage = (name, data) => {
  const file = join(dir, name)
  mkdirSync(resolve(file, '..'), { recursive: true })
  writeFileSync(file, data)
}
const read = name => readFileSync(join(source, name), 'utf8')
const manifest = JSON.parse(read('app.json'))
if (!web)
  manifest.packages = manifest.packages.filter(
    name => name !== 'local/note-preview'
  )
stage('app.json', JSON.stringify(manifest))
const adapter = read('app.ts')
assert.equal(adapter.split('@vx/notes').length, 2)
stage('app.ts', adapter.replace('@vx/notes', './notes'))
copyFileSync(
  join(root, 'packages/vx/products/notes/src/index.ts'),
  join(dir, 'notes.ts')
)
copyFileSync(
  join(root, 'packages/vx/native/exact3/index.contract'),
  join(dir, 'ui.contract')
)
stage(
  'preview.contract',
  read(web ? 'preview.contract' : 'preview.macos.contract')
)
// vx-bot/NOTE: Only the Apple host accepts a row swipe. Both hosts render a Move to Trash button.
const swipe = ' delete=update(n, "trash") disabled=(locked || n.trashed)'
const view = read('app.contract')
assert.equal(view.split(swipe).length, 2)
stage('app.contract', web ? view.replace(swipe, '') : view)
for (const file of [
  'modules/notebook/module.contract',
  web
    ? 'modules/notebook/web/index.mjs'
    : 'modules/notebook/macos/Notebook.swift'
])
  stage(file, read(file))
if (web) {
  const mod = 'modules/note-preview'
  stage(mod + '/module.contract', read(mod + '/module.contract'))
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
