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
import { buildAdapter, resolveProduct } from './registry.mjs'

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

const kotlin = (source, dir, folder, file, account = false) => {
  const path = join('modules', folder, 'android')
  mkdirSync(join(dir, path), { recursive: true })
  copyFileSync(
    join(workspace, 'packages/vx/native/exact3/android/PilotStore.kt'),
    join(dir, path, 'PilotStore.kt')
  )
  copyFileSync(
    account
      ? join(source, 'native-account/android', file)
      : join(source, path, file),
    join(dir, path, file)
  )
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

// vx-bot/NOTE: Stage only the registered offline CRM. Its connected lab,
// generated HTTP client and runtime fixtures stay out of the release inputs.
export const stageCrm = (dir, target) => {
  assert(['macos', 'ios', 'android', 'web'].includes(target))
  const row = resolveProduct(workspace, 'crm')
  assert.equal(row.adapter, 'local-drafts')
  assert.equal(row.applicationId, 'app.vezham.crm')
  assert.equal(row.androidApplicationId, row.applicationId)
  const { identity, storage, transport, capabilities, grants, runtimeGrants } =
    buildAdapter(row, target)
  assert.deepEqual(
    [identity, storage, transport, capabilities, grants, runtimeGrants],
    ['none', 'settings', 'none', ['storage'], ['storage.persist'], []]
  )
  const source = join(workspace, row.path, 'exact3')
  const config = JSON.parse(readFileSync(join(source, 'app.json'), 'utf8'))
  assert.deepEqual(Object.keys(config).sort(), ['app', 'host', 'name'])
  assert.equal(config.app.id, row.applicationId)
  assert.equal(config.app.name, 'Vezham CRM')
  assert(config.host[target])
  mkdirSync(join(dir, 'rules'), { recursive: true })
  stageNativeUI(dir, target)
  writeFileSync(
    join(dir, 'app.json'),
    JSON.stringify({ ...config, host: { [target]: config.host[target] } }),
    { flag: 'wx' }
  )
  // vx-bot/NOTE: Enable the two reviewed slots only in the standalone product.
  // Native Go reads the original session-only Contract.
  let view = readFileSync(join(source, 'app.contract'), 'utf8')
  assert(!/\bpersist\b/.test(view))
  for (const slot of [
    'state snapshot = ""',
    'state drafts: LocalDraft[16] = []'
  ]) {
    const line = '  ' + slot + '\n'
    assert.equal(view.split(line).length, 2, 'Missing or repeated CRM slot')
    view = view.replace(line, '  ' + slot + ' persist\n')
  }
  writeFileSync(join(dir, 'app.contract'), view, { flag: 'wx' })
  const ts = readFileSync(join(source, 'app.ts'), 'utf8')
  const code = ts.replaceAll("from '@vx/crm'", "from './rules/index'")
  assert.notEqual(code, ts)
  writeFileSync(join(dir, 'app.ts'), code, { flag: 'wx' })
  copyFileSync(
    join(workspace, 'packages/vx/products/crm/src/index.ts'),
    join(dir, 'rules/index.ts')
  )
}

// vx-bot/NOTE: Web uses explicit buttons for the actions available through native row swipes.
export const hostView = (view, product, target) => {
  const swipe =
    product === 'todos'
      ? ' delete=change(task.id, task.version, task.operation, true, task.done) disabled=(task.locked || busy)'
      : ' delete=update(n, "trash") disabled=(locked || n.trashed)'
  assert(['todos', 'notes'].includes(product))
  assert.equal(view.split(swipe).length, 2)
  return target === 'web' ? view.replace(swipe, '') : view
}

export const stageConnected = (
  dir,
  target = 'macos',
  { macOnly = false, mode = 'check' } = {}
) => {
  assert(!macOnly || target === 'macos')
  assert(['web', 'macos', 'ios', 'android'].includes(target))
  const row = resolveProduct(workspace, 'todos')
  const settings = buildAdapter(row, target, mode)
  assert(
    settings.identity === 'fixture' || settings.identity === 'oidc',
    'Use Native Go for isolated previews'
  )
  const account = settings.identity === 'oidc'
  assert(
    !account || target !== 'macos' || macOnly,
    'Standalone Mac provider must exclude web'
  )
  const source = join(workspace, row.path, 'exact3/connected')
  const provider = account ? join(source, 'native-account') : source
  const read = (root, file) => readFileSync(join(root, file), 'utf8')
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
  const view = [
    read(provider, 'signin.contract'),
    read(source, 'actions.contract'),
    read(
      provider,
      account && target === 'android'
        ? 'workspace.android.contract'
        : 'workspace.contract'
    ),
    read(source, 'app.contract'),
    '            text "' +
      (account ? 'Workspace ready' : 'Local workspace') +
      '" testId="ready"\n'
  ].join('')
  writeFileSync(join(dir, 'app.contract'), hostView(view, 'todos', target))
  const store = 'modules/todo-store'
  const copy = (name, destination = name) => {
    const file = join(dir, store, destination)
    mkdirSync(resolve(file, '..'), { recursive: true })
    copyFileSync(join(source, store, name), file)
  }
  if (account) {
    const file = join(dir, store, 'module.contract')
    mkdirSync(join(dir, store), { recursive: true })
    const requirements = settings.grants
      .map(grant => '  requires ' + grant + '\n')
      .join('')
    writeFileSync(
      file,
      'module:\n' + requirements + read(provider, 'operations.contract')
    )
  } else copy('module.contract')
  if (target === 'android')
    kotlin(source, dir, 'todo-store', 'TodoStore.kt', account)
  else if (account) {
    const folder = join(dir, store, target === 'ios' ? 'apple' : 'macos')
    mkdirSync(folder, { recursive: true })
    copyFileSync(
      join(provider, 'TodoStore.swift'),
      join(folder, 'TodoStore.swift')
    )
  } else if (target === 'ios')
    copy('macos/TodoStore.swift', 'apple/TodoStore.swift')
  else {
    copy('macos/TodoStore.swift')
    if (!macOnly) copy('web/index.mjs')
  }
  const identity = read(
    provider,
    account ? 'confirm.ts.template' : 'lab.ts.template'
  )
  // vx-bot/NOTE: Exact resolves relative files only. Relocate the two workspace imports
  // vx-bot/NOTE: independently of provider selection and preserve the product rules byte for byte.
  const shared = read(source, 'app.ts')
    .replace("from '@vx/todos/connected'", "from './connected'")
    .replace("from '@vx/todos/workspace'", "from './workspace'")
  assert(!shared.includes('@vx/'))
  assert.deepEqual(settings.runtimeGrants, ['clock'])
  writeFileSync(join(dir, 'app.ts'), [shared, identity].join('\n'))
  copyFileSync(rules, join(dir, 'connected.ts'))
  copyFileSync(
    resolve(rules, '../generated/workspace.generated.ts'),
    join(dir, 'workspace.ts')
  )
}

export const stageNotes = (dir, target = 'macos', env = process.env) => {
  assert(['web', 'macos', 'ios', 'android'].includes(target))
  const web = target === 'web'
  const row = resolveProduct(workspace, 'notes')
  const settings = buildAdapter(row, target)
  assert.equal(settings.storage, web ? 'browser' : 'sqlite')
  const source = join(workspace, row.path, 'exact3')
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
  const view = read('storage.contract') + read('app.contract')
  stage('app.contract', hostView(view, 'notes', target))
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
