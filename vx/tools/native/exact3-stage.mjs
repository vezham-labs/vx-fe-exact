import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import {
  androidContributions,
  androidLibraries,
  library
} from './exact3-android-libs.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
const ios = { ios: { minimumOS: '17.0', deviceFamily: ['iphone', 'ipad'] } }

// vx-bot/NOTE: Exact indexes web receipts by device and inode. A remount
// can change the device number while leaving the old directory in place.
export const localWebSite = dir =>
  join(dir, 'dist-' + statSync(dir, { bigint: true }).dev.toString(16))

const setMobileHost = (target, app) => {
  if (target === 'ios') app.host = ios
  if (target === 'android') {
    app.host = { android: { applicationId: app.app.id, minSdkVersion: 31 } }
    assert.equal(app.android, undefined)
    app.android = { contributions: androidContributions }
  }
}

const kotlin = (source, dir, folder, file) => {
  const path = join('modules', folder, 'android')
  mkdirSync(join(dir, path), { recursive: true })
  copyFileSync(
    join(workspace, 'packages/vx/native/exact3/android/PilotStore.kt'),
    join(dir, path, 'PilotStore.kt')
  )
  copyFileSync(join(source, path, file), join(dir, path, file))
  for (const name of androidLibraries)
    writeFileSync(join(dir, path, name), library(name), { flag: 'wx' })
}

export const stageNativeUI = (dir, target) => {
  const source = join(workspace, 'packages/vx/native/exact3')
  const copy = (name, dest = name) =>
    copyFileSync(join(source, name), join(dir, dest))
  copy('index.contract', 'ui.contract')
  copy('controls.contract')
  if (target === 'web') copy('controls.web.contract')
}

export const stageConnected = (
  dir,
  target = 'macos',
  { macOnly = false } = {}
) => {
  assert(!macOnly || target === 'macos')
  assert(['web', 'macos', 'ios', 'android'].includes(target))
  const web = target === 'web'
  const source = join(workspace, 'apps/todos-native/exact3/connected')
  const rules = join(workspace, 'packages/vx/products/todos/src/connected.ts')
  mkdirSync(dir, { recursive: true })
  stageNativeUI(dir, target)
  const manifest = join(source, 'app.json')
  if (macOnly) {
    const app = JSON.parse(readFileSync(manifest, 'utf8'))
    delete app.host.web
    writeFileSync(join(dir, 'app.json'), JSON.stringify(app))
  } else if (target === 'ios' || target === 'android') {
    const app = JSON.parse(readFileSync(manifest, 'utf8'))
    setMobileHost(target, app)
    writeFileSync(join(dir, 'app.json'), JSON.stringify(app))
  } else copyFileSync(manifest, join(dir, 'app.json'))
  // vx-bot/NOTE: The native hosts accept row swipe actions. The browser retains the same visible Delete button.
  const view = readFileSync(join(source, 'app.contract'), 'utf8')
  const swipe =
    ' delete=change(task.id, task.version, task.operation, true, task.done) disabled=(task.locked || busy)'
  assert.equal(view.split(swipe).length, 2)
  writeFileSync(join(dir, 'app.contract'), web ? view.replace(swipe, '') : view)
  const store = 'modules/todo-store'
  const copy = (name, destination = name) => {
    const file = join(dir, store, destination)
    mkdirSync(resolve(file, '..'), { recursive: true })
    copyFileSync(join(source, store, name), file)
  }
  copy('module.contract')
  if (target === 'android') kotlin(source, dir, 'todo-store', 'TodoStore.kt')
  else if (target === 'ios')
    copy('macos/TodoStore.swift', 'apple/TodoStore.swift')
  else {
    copy('macos/TodoStore.swift')
    if (!macOnly) copy('web/index.mjs')
  }
  const adapter = readFileSync(join(source, 'app.ts'), 'utf8')
  assert.equal(adapter.split('@vx/todos/connected').length, 2)
  assert.equal(adapter.split('@vx/todos/workspace').length, 2)
  writeFileSync(
    join(dir, 'app.ts'),
    adapter
      .replace('@vx/todos/connected', './connected')
      .replace('@vx/todos/workspace', './workspace')
  )
  copyFileSync(rules, join(dir, 'connected.ts'))
  copyFileSync(
    resolve(rules, '../generated/workspace.generated.ts'),
    join(dir, 'workspace.ts')
  )
}

export const stageNotes = (dir, target = 'macos', env = process.env) => {
  assert(['web', 'macos', 'ios', 'android'].includes(target))
  const web = target === 'web'
  const source = join(workspace, 'apps/notes-native/exact3')
  const stage = (name, data) => {
    const file = join(dir, name)
    mkdirSync(resolve(file, '..'), { recursive: true })
    writeFileSync(file, data)
  }
  const read = name => readFileSync(join(source, name), 'utf8')
  const manifest = JSON.parse(read('app.json'))
  if (target === 'ios' || target === 'android') setMobileHost(target, manifest)
  if (!web)
    manifest.packages = manifest.packages.filter(
      name => name !== 'local/note-preview'
    )
  stage('app.json', JSON.stringify(manifest))
  const adapter = read('app.ts')
  assert.equal(adapter.split('@vx/notes').length, 2)
  stage('app.ts', adapter.replace('@vx/notes', './notes'))
  copyFileSync(
    join(workspace, 'packages/vx/products/notes/src/index.ts'),
    join(dir, 'notes.ts')
  )
  stageNativeUI(dir, target)
  stage(
    'preview.contract',
    read(web ? 'preview.contract' : 'preview.macos.contract')
  )
  // vx-bot/NOTE: The native hosts accept row swipes. Both hosts render a Move to Trash button.
  const swipe = ' delete=update(n, "trash") disabled=(locked || n.trashed)'
  const view = read('app.contract')
  assert.equal(view.split(swipe).length, 2)
  stage('app.contract', web ? view.replace(swipe, '') : view)
  if (target === 'android') {
    stage(
      'modules/notebook/module.contract',
      read('modules/notebook/module.contract')
    )
    kotlin(source, dir, 'notebook', 'Notebook.kt')
    return
  }
  for (const file of [
    'modules/notebook/module.contract',
    web
      ? 'modules/notebook/web/index.mjs'
      : 'modules/notebook/macos/Notebook.swift'
  ])
    stage(
      target === 'ios' ? file.replace('/macos/', '/apple/') : file,
      read(file)
    )

  if (web) {
    const description = 'modules/note-preview/module.contract'
    stage(description, read(description))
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
          join(workspace, 'packages/vx/react/src/markdown.tsx'),
        '--outfile=' + join(dir, mod, 'web/index.mjs')
      ],
      { env, stdio: 'inherit' }
    )
  }
}

export const checkControls = (source, dir, target, invoke) => {
  const suite = 'controls.test.contract'
  const file = join(dir, suite)
  copyFileSync(join(source, suite), file)
  const cases = Array.from(
    readFileSync(file, 'utf8').matchAll(/^test "([^"]+)"/gm),
    m => m[1]
  )
  assert(cases.length > 0)
  const { result } = invoke(dir, 'controls', 'test', suite, '--target', target)
  assert.deepEqual(
    result.tests.map(row => row.name),
    cases
  )
  for (const row of result.tests) {
    assert.equal(row.platform, target)
    assert.equal(row.file, suite)
    assert.deepEqual(row.failures, [])
    assert(
      row.checkpoint && row.inputs.some(input => input.startsWith('press '))
    )
    console.log('PASS', target, 'Contract engine', row.name)
  }
}
