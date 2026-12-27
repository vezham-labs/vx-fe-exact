import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { startLab } from './lab.mjs'
import { macTest } from './mac-test.mjs'
import { webTest } from './web-test.mjs'
import { workspaceMac } from './workspace-mac.mjs'
import { workspaceWeb } from './workspace-web.mjs'

const source = import.meta.dirname
const workspace = resolve(source, '../../../..')
const react = join(workspace, 'apps/todos/.output/public')
const rules = join(workspace, 'packages/vx/products/todos/src/connected.ts')
const stage = dir => {
  mkdirSync(dir, { recursive: true })
  for (const name of ['app.contract', 'app.json'])
    copyFileSync(join(source, name), join(dir, name))
  cpSync(join(source, 'modules'), join(dir, 'modules'), { recursive: true })
  const adapter = readFileSync(join(source, 'app.ts'), 'utf8')
  assert.equal(adapter.split('@vx/todos/connected').length, 2)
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

export const connected = async ({ target, cli, env, invoke }) => {
  const native = target === 'connected-macos'
  assert(native || target === 'connected-web')
  assert(
    process.env.TODO_API_BIN,
    'Set TODO_API_BIN to the loopback Go fixture'
  )
  realpathSync(process.env.TODO_API_BIN)
  if (native) {
    assert(
      process.env.TODO_RESTORE_MAC,
      'Set TODO_RESTORE_MAC to the previous signed development client'
    )
    realpathSync(process.env.TODO_RESTORE_MAC)
  } else
    assert(
      existsSync(join(react, '_shell.html')),
      'Build the React Todos product first'
    )
  const root = resolve(source, '../../target/exact3', target)
  const web = join(root, 'web')
  const site = join(web, 'dist')
  stage(web)
  assert.equal(invoke(web, 'check', 'check', 'web').result.ok, true)
  execFileSync(cli, ['--static-web', 'build', '.', '--out', site], {
    env,
    cwd: web,
    stdio: 'inherit'
  })
  assert(existsSync(join(site, 'index.html')))
  let bundle
  if (native) {
    const mac = join(root, 'macos')
    stage(mac)
    assert.equal(invoke(mac, 'check', 'check', 'macos').result.ok, true)
    const { result } = invoke(mac, 'build', 'build', 'macos')
    assert.equal(result.flavor, 'development')
    assert.equal(result.distributable, false)
    bundle = result.bundle
    assert.equal(
      realpathSync(bundle),
      join(realpathSync(mac), '.exact/build/macos/ConnectedTodos.app')
    )
  }
  const verify = async (signed, run) => {
    const folder = realpathSync(mkdtempSync(join(tmpdir(), 'vx-todo-e3-')))
    try {
      const lab = await startLab(folder, site, react, signed)
      try {
        await run(folder, lab, bundle)
      } finally {
        await lab.stop()
      }
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }
  await verify(false, native ? macTest : webTest)
  await verify(true, native ? workspaceMac : workspaceWeb)
}
