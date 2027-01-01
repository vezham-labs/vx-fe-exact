import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

import { isProduct } from '../catalog.mjs'
import { revision } from '../exact3-runtime.mjs'
import { stageConnected, stageNativeUI, stageNotes } from '../exact3-stage.mjs'
import { resolveProduct } from '../registry.mjs'
import { stageProduct } from '../stage-product.mjs'

export const workspace = resolve(import.meta.dirname, '../../../..')
export const digest = data => createHash('sha256').update(data).digest('hex')
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const fixture = 'packages/vx/native/exact3/playground'
const playground = {
  name: 'playground',
  adapter: 'playground',
  path: fixture,
  applicationId: 'app.vezham.native.playground'
}

export const pair = key => {
  assert(
    isProduct(key),
    'Supply --product=<registered key> or --product=playground'
  )
  const row = key === 'playground' ? playground : resolveProduct(workspace, key)
  const path =
    row === playground
      ? 'apps-internals/react-playground'
      : row.path.slice(0, -'-native'.length)
  const manifest = join(workspace, path, 'project.json')
  if (!existsSync(manifest)) return { row, react: null }
  assert.equal(realpathSync(manifest), manifest)
  const { name, projectType, targets } = json(manifest)
  assert.equal(name, row === playground ? 'react-playground' : key)
  assert(
    projectType === 'application' && targets.build,
    'Missing React application build'
  )
  return { row, react: { path, name } }
}

const stage = async (dir, row) => {
  const target = 'macos',
    base = join(workspace, row.path)
  const suite = 'controls.test.contract'
  switch (row.adapter) {
    case 'playground': {
      const { playgroundSources } = await import(join(base, 'inputs.mjs'))
      const files = playgroundSources(
        readFileSync(join(base, 'app.contract'), 'utf8')
      )
      for (const [name, text] of Object.entries(files)) {
        assert(['app.ts', 'app.contract'].includes(name))
        writeFileSync(join(dir, name), text)
      }
      copyFileSync(join(base, 'app.json'), join(dir, 'app.json'))
      copyFileSync(
        join(base, '../patterns.contract'),
        join(dir, 'patterns.contract')
      )
      stageNativeUI(dir, target)
      renameSync(join(dir, 'ui.contract'), join(dir, 'index.contract'))
      copyFileSync(join(base, suite), join(dir, suite))
      break
    }
    case 'workspace':
      stageConnected(dir, target, { macOnly: true })
      copyFileSync(join(base, 'exact3/connected', suite), join(dir, suite))
      break
    case 'notebook':
      stageNotes(dir, target)
      copyFileSync(join(base, 'exact3', suite), join(dir, suite))
      break
    case 'local-drafts':
    case 'isolated':
      stageProduct(dir, row, target)
      return 'app.test.contract'
    default:
      throw Error('No Mac adapter for ' + row.adapter)
  }
  return suite
}

export const inputs = async row => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-review-'))
  try {
    const suite = await stage(dir, row)
    const { app, host } = json(join(dir, 'app.json'))
    assert.equal(app.id, row.applicationId)
    assert(host.macos)
    const files = {}
    for (const entry of readdirSync(dir, {
      recursive: true,
      withFileTypes: true
    })) {
      if (entry.isDirectory()) continue
      const file = join(entry.parentPath, entry.name)
      const key = relative(dir, file)
      assert(
        entry.isFile() &&
          /^[\w-]+(?:[/.][\w-]+)*\.(?:contract|ts|swift|json)$/.test(key),
        'Unexpected review input ' + key
      )
      if (/\.(spec|test)\.ts$/.test(key)) continue
      files[key] = readFileSync(file, 'utf8')
    }
    const tests = Array.from(
      files[suite].matchAll(/^test "([^"]+)"/gm),
      m => m[1]
    )
    assert(tests.length, 'Missing macOS Contract tests')
    const manifest = Object.keys(files)
      .sort()
      .map(path => [path, digest(files[path])])
    const info = {
      product: row.name,
      id: app.id,
      sdk: revision,
      inputs: digest(JSON.stringify(manifest)),
      tests
    }
    return { info, files, suite }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
