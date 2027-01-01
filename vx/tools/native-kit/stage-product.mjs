import assert from 'node:assert/strict'
import {
  cpSync,
  lstatSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { stageCrm, stageNativeUI } from './exact3-stage.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
const read = path => {
  assert.equal(realpathSync(path), path, 'Expected unlinked product source')
  return readFileSync(path, 'utf8')
}
const json = path => JSON.parse(read(path))

export const stageProduct = (
  dir,
  row,
  target,
  project = join(workspace, row.path)
) => {
  const key = row.name
  const source = join(project, 'exact3')
  const pkg = json(join(project, 'package.json'))
  assert(pkg.private === true && pkg.name === key + '-native')
  assert.equal(row.preview, 'isolated')
  const alias = row.shared
  const root = join(workspace, 'packages/vx/products', key)
  assert.equal(realpathSync(root), root)
  assert.equal(json(join(root, 'package.json')).name, alias)
  assert.equal(pkg.dependencies[alias], 'workspace:*')
  const config = json(join(source, 'app.json'))
  assert(Object.hasOwn(config.host, target), 'Missing host ' + target)

  // vx-bot/NOTE: Exact only bundles relative sources. Stage the live product rules without editing the web or native checkout.
  const stage = dir => {
    for (const file of ['app.contract', 'app.test.contract'])
      writeFileSync(join(dir, file), read(join(source, file)))
    writeFileSync(
      join(dir, 'app.json'),
      JSON.stringify({ ...config, host: { [target]: config.host[target] } })
    )
    const code = read(join(source, 'app.ts'))
    const staged = code
      .replaceAll(`from '${alias}'`, "from './rules/index'")
      .replaceAll(`from "${alias}"`, 'from "./rules/index"')
    if (code !== staged) {
      cpSync(join(root, 'src'), join(dir, 'rules'), {
        recursive: true,
        filter: path => {
          const info = lstatSync(path)
          assert(!info.isSymbolicLink(), 'Expected regular product sources')
          return info.isDirectory() || (info.isFile() && path.endsWith('.ts'))
        }
      })
    }
    writeFileSync(join(dir, 'app.ts'), staged)
  }
  if (row.adapter === 'local-drafts') {
    assert.equal(key, 'crm')
    stageCrm(dir, target)
    writeFileSync(
      join(dir, 'app.test.contract'),
      read(join(source, 'app.test.contract'))
    )
  } else stage(dir)
  if (
    row.adapter !== 'local-drafts' &&
    pkg.dependencies['@vx/native'] === 'workspace:*'
  ) {
    stageNativeUI(dir, target)
  }
  return config
}
