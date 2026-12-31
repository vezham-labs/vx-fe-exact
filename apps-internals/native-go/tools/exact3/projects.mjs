import assert from 'node:assert/strict'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { location } from '../../../../vx/tools/native-kit/catalog.mjs'
import {
  indexPath,
  builtins as names,
  productDefinition,
  projects,
  validateRegistry
} from '../../../../vx/tools/native-kit/registry.mjs'

const root = resolve(import.meta.dirname, '../../../..')

const commands = ['dev', 'preview', 'dev-exact3-mac']
const entry = 'apps-internals/native-go/tools/exact3/dev.mjs'
export { indexPath }

const file = path => {
  assert.equal(realpathSync(path), path, 'Refusing linked preview sources')
  const stat = lstatSync(path)
  assert(
    stat.isFile() && stat.size <= 1024 * 1024,
    'Expected a small source file'
  )
  return readFileSync(path, 'utf8')
}
const json = path => JSON.parse(file(path))

const config = (pkg, key, { offset, category }) => {
  assert(
    pkg.private === true && pkg.name === key + '-native',
    'Expected private native package'
  )
  assert(
    Array.isArray(pkg.nx?.tags) &&
      pkg.nx.tags.includes('exact:3') &&
      pkg.nx.tags.includes('category:' + category),
    'Expected Exact 3 project'
  )
  assert.equal(pkg.dependencies?.['@vx/' + key], 'workspace:*')
  const script = 'node ' + offset + entry
  const options = { cache: false, continuous: true }
  const scripts = { ...pkg.scripts }
  const targets = { ...pkg.nx.targets }
  for (const target of commands) {
    const old = scripts[target]
    const previous = targets[target]
    assert(
      old === undefined || old === script,
      'Conflicting Mac preview script'
    )
    assert(
      previous === undefined || isDeepStrictEqual(previous, options),
      'Conflicting Mac preview target'
    )
    scripts[target] = script
    targets[target] = options
  }
  return { ...pkg, scripts, nx: { ...pkg.nx, targets } }
}

const source = (workspace, key, project) => {
  const dir = join(workspace, project.path, 'exact3')
  const app = json(join(dir, 'app.json'))
  assert.deepEqual(
    Object.keys(app).sort(),
    ['app', 'host', 'name'],
    'Preview supports offline generated apps only'
  )
  assert.deepEqual(Object.keys(app.app).sort(), ['id', 'name'])
  assert.deepEqual(
    app.host.macos,
    { minimumOS: '14.0', window: { width: 900, height: 700 } },
    'Unsupported Mac host configuration'
  )
  const product = join(workspace, 'packages/vx/products', key)
  const alias = '@vx/' + key
  productDefinition(join(workspace, project.path), key)
  const rules = json(join(product, 'package.json'))
  assert(
    rules.name === alias && rules.private === true,
    'Expected private shared rules'
  )
  const original = file(join(dir, 'app.ts'))
  const code = original
    .replaceAll("from '" + alias + "'", "from './rules/index'")
    .replaceAll('from "' + alias + '"', 'from "./rules/index"')
  const files = {
    'app.contract': file(join(dir, 'app.contract')),
    'app.ts': code
  }
  if (project.pkg.dependencies?.['@vx/native'] === 'workspace:*') {
    const ui = join(workspace, 'packages/vx/native/exact3')
    files['ui.contract'] = file(join(ui, 'index.contract'))
    files['controls.contract'] = file(join(ui, 'controls.contract'))
  }
  if (original === code) return files
  // vx-bot/NOTE: Only regular TypeScript inputs from this project's rules
  // package are allowed beside the two application files.
  const collect = (dir, prefix) => {
    assert.equal(realpathSync(dir), dir, 'Refusing linked product rules')
    for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      assert(!item.isSymbolicLink(), 'Refusing linked product rules')
      const name = prefix + '/' + item.name
      const path = join(dir, item.name)
      if (item.isDirectory()) collect(path, name)
      else if (item.isFile() && item.name.endsWith('.ts')) {
        assert(
          /^rules\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.ts$/.test(
            name
          ),
          'Invalid rule path'
        )
        files[name] = file(path)
      }
    }
  }
  collect(join(product, 'src'), 'rules')
  assert(Object.hasOwn(files, 'rules/index.ts'), 'Missing product rules')
  return files
}

// vx-bot/NOTE: Called by @vx-cli/native:register with the Nx tree's current
// package and list. Check every input before writing either manifest.
export const registerMac = (workspace, rows, row, pkg) => {
  const updated = rows.some(r => isDeepStrictEqual(r, row))
    ? rows
    : [...rows, row]
  const selected = projects(updated)
  const project = selected.get(row.key)
  validateRegistry(
    Array.from(selected, ([key, item]) =>
      productDefinition(join(workspace, item.path), key)
    )
  )
  const next = config(pkg, row.key, project)
  source(workspace, row.key, { ...project, pkg: next })
  return { rows: updated, pkg: next }
}

export const macCatalog = (workspace = root) => {
  const list = projects(json(join(workspace, indexPath)))
  const keys = Object.freeze([...list.keys()])
  const get = key => {
    const project = list.get(key)
    assert(project, 'Unregistered Mac preview')
    const pkg = json(join(workspace, project.path, 'package.json'))
    assert.deepEqual(
      config(pkg, key, project),
      pkg,
      'Run @vx-cli/native:register'
    )
    return { ...project, pkg }
  }
  return Object.freeze({
    keys,
    allows: key => names.includes(key) || list.has(key),
    read: key => source(workspace, key, get(key)),
    path: key =>
      join(
        workspace,
        names.includes(key) ? location(key, 'app', '').path : get(key).path
      )
  })
}
