import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import {
  buildAdapter,
  builtins,
  resolveProduct
} from '../../../../vx/tools/native-kit/registry.mjs'

const workspace = resolve(import.meta.dirname, '../../../..')
const source = path => readFileSync(join(workspace, path), 'utf8')
const shell = {
  name: 'Vezham Native Go',
  app: { id: 'app.vezham.native.go.exact3', name: 'Vezham Native Go' },
  host: { macos: { minimumOS: '14.0', window: { width: 900, height: 700 } } }
}

export const edit = (text, from, to, count = 1) => {
  assert.equal(
    text.split(from).length - 1,
    count,
    'Unexpected preview source near ' + from
  )
  return text.replaceAll(from, to)
}

export const sources = (project, catalog) => {
  if (!builtins.includes(project)) {
    assert(catalog?.allows(project), 'Unknown Exact 3 preview')
    return { 'app.json': JSON.stringify(shell), ...catalog.read(project) }
  }
  const row = resolveProduct(workspace, project)
  const preview = buildAdapter(row, 'macos', 'preview')
  assert.equal(preview.applicationId, shell.app.id)
  assert.deepEqual(preview.capabilities, [])
  assert.deepEqual(preview.grants, [])
  assert.deepEqual(preview.runtimeGrants, [])
  const app = row.path + '/exact3/'
  const contract = source(app + 'app.contract')
  const core = source('packages/vx/products/' + project + '/src/index.ts')
  const config = {
    'app.json': JSON.stringify(shell),
    'ui.contract': source('packages/vx/native/exact3/index.contract'),
    'controls.contract': source('packages/vx/native/exact3/controls.contract')
  }
  if (row.adapter === 'workspace')
    return {
      ...config,
      'app.contract': contract,
      'app.ts': edit(source(app + 'app.ts'), "'@vx/todos'", "'./todo-core'"),
      'todo-core.ts': core
    }
  return {
    ...config,
    'app.contract': source(app + 'session.contract') + contract,
    'app.ts': readFileSync(
      join(import.meta.dirname, 'notes.ts.template'),
      'utf8'
    ),
    'notes.ts': core,
    'preview.contract': source(app + 'preview.macos.contract')
  }
}

export const mobileSources = (target, project, catalog) => {
  assert(['android', 'ios'].includes(target), 'Unknown preview platform')
  const files = sources(project, catalog)
  const config = JSON.parse(files['app.json'])
  assert.equal(config.app.id, 'app.vezham.native.go.exact3')
  config.host =
    target === 'android'
      ? { android: { applicationId: config.app.id, minSdkVersion: 31 } }
      : { ios: { minimumOS: '17.0', deviceFamily: ['iphone', 'ipad'] } }
  return { ...files, 'app.json': JSON.stringify(config) }
}
export const pilotSources = target => {
  const mobile = project => mobileSources(target, project)
  const initial = mobile('todos')
  const renamed = {
    ...initial,
    'app.contract': edit(
      initial['app.contract'],
      'text "My tasks"',
      'text "Review tasks"'
    )
  }
  const team = {
    ...renamed,
    'todo-core.ts': edit(
      initial['todo-core.ts'],
      "case 'add': {\n      const title = action.title.trim()",
      "case 'add': {\n      const title = 'Team ' + action.title.trim()"
    )
  }
  return {
    todos: initial,
    contract: renamed,
    logic: team,
    notes: mobile('notes')
  }
}

export const stage = (dir, files) => {
  mkdirSync(dir, { mode: 0o700 })
  for (const [name, data] of Object.entries(files)) {
    if (
      /^rules\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.ts$/.test(
        name
      )
    )
      mkdirSync(dirname(join(dir, name)), { recursive: true, mode: 0o700 })
    else assert(/^[a-z-]+\.(contract|ts|json)$/.test(name))
    writeFileSync(join(dir, name), data, { flag: 'wx', mode: 0o600 })
  }
}
