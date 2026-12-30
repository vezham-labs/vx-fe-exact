import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { labFamilies } from './lab/jobs.mjs'

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const tag = 'native-go:preview'
const name = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const reserved = new Set(['inventory', 'constructor', 'prototype', 'compiled'])
export const isProduct = key =>
  typeof key === 'string' &&
  key.length <= 63 &&
  name.test(key) &&
  !reserved.has(key)
const isProject = key => key === 'inventory' || isProduct(key)

const folders = {
  app: 'apps',
  showcase: 'apps-showcases',
  suite: 'apps-suites',
  platform: 'apps-platforms',
  widget: 'apps-widgets',
  pod: 'apps-pods',
  internal: 'apps-internals',
  vezham: 'apps-vezham'
}
const group = segment =>
  /^[a-z0-9][a-z0-9.-]*$/.test(segment) && !segment.endsWith('.')

export const location = (key, category = 'app', directory = '') => {
  assert(
    isProduct(key) && Object.hasOwn(folders, category),
    'Invalid native product or category'
  )
  const parts = directory ? directory.split('/') : []
  assert(parts.every(group), 'Invalid native project group')
  return {
    path: [folders[category], ...parts, key + '-native'].join('/'),
    offset: '../'.repeat(parts.length + 2)
  }
}

export const previewTarget = (offset = '../../') => {
  const command =
    'node ' + offset + 'apps-internals/native-go/tools/preview.mjs '
  return {
    executor: 'nx:run-commands',
    cache: false,
    continuous: true,
    defaultConfiguration: 'macos',
    options: { cwd: '{projectRoot}', forwardAllArgs: false },
    configurations: Object.fromEntries(
      ['macos', ...labFamilies].map(family => [
        family,
        { command: command + family }
      ])
    )
  }
}

export const register = (pkg, key, category = 'app', directory = '') => {
  const { offset } = location(key, category, directory)
  assert(
    isProduct(key) && pkg.name === key + '-native' && pkg.private === true,
    'Use a private <product>-native Nx project'
  )
  const next = structuredClone(pkg)
  const nx = (next.nx ??= {})
  const targets = (nx.targets ??= {})
  const scripts = (next.scripts ??= {})
  const dev = 'node ' + offset + 'apps-internals/native-go/tools/dev.mjs'
  assert(
    !scripts.preview && (!scripts.dev || scripts.dev === dev),
    'Existing project commands conflict with Native Go'
  )
  const preview = previewTarget(offset)
  if (targets.preview && !isDeepStrictEqual(targets.preview, preview)) {
    // vx-bot/NOTE: Only migrate the exact configuration generated before Duo support.
    const previous = structuredClone(preview)
    delete previous.configurations.duo
    assert.deepEqual(
      targets.preview,
      previous,
      'Refusing to replace preview target'
    )
  }
  const options = { cache: false, continuous: true }
  assert(
    !targets.dev || isDeepStrictEqual(targets.dev, options),
    'Refusing to replace dev target'
  )
  scripts.dev = dev
  targets.dev = options
  targets.preview = preview
  nx.tags ??= []
  if (!nx.tags.includes(tag)) nx.tags.push(tag)
  return next
}

// vx-bot/NOTE: Only a project's own Contract, data module and optional @vx/<product> rules are exposed.
// vx-bot/NOTE: A standalone app may use storage that Native Go must never receive.
export const previewData = dir =>
  existsSync(join(dir, 'app.preview.ts')) ? 'app.preview.ts' : 'app.ts'

export const fields = (key, source, offset = '../../') => {
  assert(isProject(key), 'Invalid preview identifier')
  const app = read(join(source, 'app.json'))
  const paths = read(join(source, 'tsconfig.json')).compilerOptions.paths ?? {}
  const inputs = { contract: 'app.contract', data: previewData(source) }
  if (!app.typescript?.sources && !Object.keys(paths).length) return inputs
  const dir = offset + 'packages/vx/products/' + key + '/src'
  assert.deepEqual(
    app.typescript?.sources,
    { core: dir },
    'Only the matching shared rules directory is supported'
  )
  assert.deepEqual(
    paths,
    { ['@vx/' + key]: [dir + '/index.ts'] },
    'Unexpected rules alias'
  )
  return { ...inputs, rules: dir + '/index.ts' }
}

const checkPin = (dir, pin) => {
  const file = join(
    dir,
    existsSync(join(dir, 'exact2.mjs')) ? 'exact2.mjs' : 'exact.mjs'
  )
  assert(
    realpathSync(file) === file &&
      readFileSync(file, 'utf8').includes('const commit = "' + pin + '";'),
    'Exact revision mismatch for ' + dir
  )
}

export const registration = (root, pin, key, category, directory) => {
  const { path, offset } = location(key, category, directory)
  const dir = resolve(root, path)
  for (const name of ['package.json', 'app.json', 'tsconfig.json']) {
    const file = join(dir, name)
    assert(
      realpathSync(file) === file,
      'Linked project files are not supported'
    )
  }
  checkPin(dir, pin)
  for (const relative of Object.values(fields(key, dir, offset))) {
    const file = resolve(dir, relative)
    assert(realpathSync(file) === file, 'Linked inputs are not supported')
  }
  return register(read(join(dir, 'package.json')), key, category, directory)
}

export const discover = (root, pin) => {
  const entries = new Map()
  const scan = (parent, depth) => {
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory() || !group(entry.name)) continue
      const dir = join(parent, entry.name)
      const file = join(dir, 'package.json')
      if (!existsSync(file)) {
        if (!existsSync(join(dir, 'project.json'))) scan(dir, depth + 1)
        continue
      }
      if (!entry.name.endsWith('-native')) continue
      assert(realpathSync(file) === file, 'Linked project manifest')
      const pkg = read(file)
      if (!pkg.nx?.tags?.includes(tag)) continue
      const key = entry.name.slice(0, -7)
      assert(
        isProduct(key) && pkg.name === entry.name && pkg.private === true,
        'Unsafe Native Go project registration'
      )
      assert(!entries.has(key), 'Duplicate Native Go project ' + key)
      checkPin(dir, pin)
      fields(key, dir, '../'.repeat(depth))
      entries.set(key, dir)
    }
  }
  for (const folder of Object.values(folders)) {
    const dir = resolve(root, folder)
    if (existsSync(dir)) {
      assert(realpathSync(dir) === dir, 'Linked category root')
      scan(dir, 2)
    }
  }
  return Object.fromEntries(entries)
}
