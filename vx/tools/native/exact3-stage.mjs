import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const workspace = resolve(import.meta.dirname, '../../..')
const ios = { ios: { minimumOS: '17.0', deviceFamily: ['iphone', 'ipad'] } }

export const stageConnected = (dir, target = 'macos') => {
  assert(['web', 'macos', 'ios'].includes(target))
  const web = target === 'web'
  const source = join(workspace, 'apps/todos-native/exact3/connected')
  const rules = join(workspace, 'packages/vx/products/todos/src/connected.ts')
  mkdirSync(dir, { recursive: true })
  const manifest = join(source, 'app.json')
  if (target === 'ios') {
    const app = JSON.parse(readFileSync(manifest, 'utf8'))
    app.host = ios
    writeFileSync(join(dir, 'app.json'), JSON.stringify(app))
  } else copyFileSync(manifest, join(dir, 'app.json'))
  // vx-bot/NOTE: Apple accepts row swipe actions. The browser retains the same visible Delete button.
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
  if (target === 'ios') copy('macos/TodoStore.swift', 'apple/TodoStore.swift')
  else {
    copy('macos/TodoStore.swift')
    copy('web/index.mjs')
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

export const stageNotes = (dir, target = 'macos') => {
  assert(['web', 'macos', 'ios'].includes(target))
  const web = target === 'web'
  const source = join(workspace, 'apps/notes-native/exact3')
  const stage = (name, data) => {
    const file = join(dir, name)
    mkdirSync(resolve(file, '..'), { recursive: true })
    writeFileSync(file, data)
  }
  const read = name => readFileSync(join(source, name), 'utf8')
  const manifest = JSON.parse(read('app.json'))
  if (target === 'ios') manifest.host = ios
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
  copyFileSync(
    join(workspace, 'packages/vx/native/exact3/index.contract'),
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
    stage(
      target === 'ios' ? file.replace('/macos/', '/apple/') : file,
      read(file)
    )

  if (web) {
    const description = 'modules/note-preview/module.contract'
    stage(description, read(description))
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
