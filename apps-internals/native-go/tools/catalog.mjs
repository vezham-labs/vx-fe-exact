import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const tag = 'native-go:preview'
const name = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const reserved = new Set(['inventory', 'constructor', 'prototype', 'compiled'])
export const isProduct = key =>
  typeof key === 'string' &&
  key.length <= 63 &&
  name.test(key) &&
  !reserved.has(key)
export const isProject = key => key === 'inventory' || isProduct(key)

export const previewTarget = () => {
  const command = 'node ../../apps-internals/native-go/tools/preview.mjs '
  return {
    executor: 'nx:run-commands',
    cache: false,
    continuous: true,
    defaultConfiguration: 'macos',
    options: { cwd: '{projectRoot}', forwardAllArgs: false },
    configurations: Object.fromEntries(
      ['macos', 'iphone', 'ipad', 'android'].map(family => [
        family,
        { command: command + family }
      ])
    )
  }
}

export const register = (pkg, key) => {
  assert(
    isProduct(key) && pkg.name === key + '-native' && pkg.private === true,
    'Use a private <product>-native Nx project'
  )
  const next = structuredClone(pkg)
  const nx = (next.nx ??= {})
  const targets = (nx.targets ??= {})
  const scripts = (next.scripts ??= {})
  const dev = 'node ../../apps-internals/native-go/tools/dev.mjs'
  assert(
    !scripts.preview && (!scripts.dev || scripts.dev === dev),
    'Existing project commands conflict with Native Go'
  )
  const preview = previewTarget()
  assert(
    !targets.preview || isDeepStrictEqual(targets.preview, preview),
    'Refusing to replace preview target'
  )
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
export const fields = (key, source) => {
  assert(isProject(key), 'Invalid preview identifier')
  const app = read(join(source, 'app.json'))
  const paths = read(join(source, 'tsconfig.json')).compilerOptions.paths ?? {}
  const inputs = { contract: 'app.contract', data: 'app.ts' }
  if (!app.typescript?.sources && !Object.keys(paths).length) return inputs
  const dir = '../../packages/vx/products/' + key + '/src'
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

export const discover = (root, pin) => {
  const apps = resolve(root, 'apps')
  const entries = []
  for (const entry of readdirSync(apps, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.endsWith('-native')) continue
    const dir = join(apps, entry.name),
      file = join(dir, 'package.json')
    if (!existsSync(file)) continue
    const pkg = read(file)
    if (!pkg.nx?.tags?.includes(tag)) continue
    const key = entry.name.slice(0, -7)
    assert(
      realpathSync(file) === file &&
        isProduct(key) &&
        pkg.name === entry.name &&
        pkg.private === true,
      'Unsafe Native Go project registration'
    )
    assert(
      readFileSync(join(dir, 'exact.mjs'), 'utf8').includes(
        'const commit = "' + pin + '";'
      ),
      'Exact revision mismatch for ' + key
    )
    fields(key, dir)
    entries.push([key, dir])
  }
  return Object.fromEntries(entries)
}
