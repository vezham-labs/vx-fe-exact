import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const workspace = resolve(import.meta.dirname, '../../..')
export const stageConnected = (dir, web = false) => {
  const source = join(workspace, 'apps/todos-native/exact3/connected')
  const rules = join(workspace, 'packages/vx/products/todos/src/connected.ts')
  mkdirSync(dir, { recursive: true })
  copyFileSync(join(source, 'app.json'), join(dir, 'app.json'))
  // vx-bot/NOTE: Apple accepts row swipe actions. The browser retains the same visible Delete button.
  const view = readFileSync(join(source, 'app.contract'), 'utf8')
  const swipe =
    ' delete=change(task.id, task.version, task.operation, true, task.done) disabled=(task.locked || busy)'
  assert.equal(view.split(swipe).length, 2)
  writeFileSync(join(dir, 'app.contract'), web ? view.replace(swipe, '') : view)
  for (const name of [
    'module.contract',
    'macos/TodoStore.swift',
    'web/index.mjs'
  ]) {
    const file = join('modules/todo-store', name)
    mkdirSync(resolve(dir, file, '..'), { recursive: true })
    copyFileSync(join(source, file), join(dir, file))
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

export const stageNotes = (dir, web) => {
  const source = join(workspace, 'apps/notes-native/exact3')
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
    stage(file, read(file))

  if (web) {
    const description = 'modules/note-preview/module.contract'
    stage(description, read(description))
  }
}
