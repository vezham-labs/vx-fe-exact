import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

import {
  checkControls,
  localWebSite,
  stageConnected
} from '../../../../vx/tools/native-kit/exact3-stage.mjs'
import { startLab } from './lab.mjs'
import { macTest } from './mac-test.mjs'
import { webTest } from './web-test.mjs'
import { workspaceMac } from './workspace-mac.mjs'
import { workspaceWeb } from './workspace-web.mjs'

const source = import.meta.dirname
const workspace = resolve(source, '../../../..')
const react = join(workspace, 'apps/todos/.output/public')
export const connected = async ({
  target,
  cli,
  env,
  invoke,
  releaseApp,
  releaseRoot
}) => {
  const optimized = target === 'connected-measure-release'
  const measuring = target === 'connected-measure' || optimized
  const release = target === 'connected-release' || optimized
  assert.equal(release, Boolean(releaseApp))
  const native = measuring || release || target === 'connected-macos'
  assert(native || target === 'connected-web')
  // vx-bot/NOTE: Exact refuses to overwrite untracked web outputs. Keep each release site's files inside the disposable build directory.
  assert.equal(
    release,
    releaseRoot !== undefined,
    'Release runs need an isolated directory'
  )
  if (release) {
    assert(isAbsolute(releaseRoot), 'Use an absolute release directory')
    mkdirSync(releaseRoot, { mode: 0o700 })
  }
  const root = releaseRoot ?? resolve(source, '../../target/exact3', target)
  const report = join(root, 'performance.json')
  if (measuring && !optimized) rmSync(report, { force: true })
  assert(
    process.env.TODO_API_BIN,
    'Set TODO_API_BIN to the loopback Go fixture'
  )
  realpathSync(process.env.TODO_API_BIN)
  if (native && !measuring) {
    assert(
      process.env.TODO_RESTORE_MAC,
      'Set TODO_RESTORE_MAC to the previous signed development client'
    )
    realpathSync(process.env.TODO_RESTORE_MAC)
  } else if (!native)
    assert(
      existsSync(join(react, '_shell.html')),
      'Build the React Todos product first'
    )
  const web = join(root, 'web')
  stageConnected(web, 'web')
  const site = release ? join(web, 'dist') : localWebSite(web)
  assert.equal(invoke(web, 'check', 'check', 'web').result.ok, true)
  execFileSync(cli, ['--static-web', 'build', '.', '--out', site], {
    env,
    cwd: web,
    stdio: 'inherit'
  })
  assert(existsSync(join(site, 'index.html')))
  if (!native) checkControls(source, web, 'web', invoke)
  let bundle = releaseApp
  if (native && !release) {
    const mac = join(root, 'macos')
    stageConnected(mac)
    assert.equal(invoke(mac, 'check', 'check', 'macos').result.ok, true)
    const { result } = invoke(mac, 'build', 'build', 'macos')
    assert.equal(result.flavor, 'development')
    assert.equal(result.distributable, false)
    if (!measuring) checkControls(source, mac, 'macos', invoke)
    bundle = result.bundle
    assert.equal(
      realpathSync(bundle),
      join(realpathSync(mac), '.exact/build/macos/ConnectedTodos.app')
    )
  }
  const launches = release ? [] : undefined
  const verify = async (signed, run) => {
    const folder = realpathSync(mkdtempSync(join(tmpdir(), 'vx-todo-e3-')))
    try {
      const lab = await startLab(folder, site, react, signed)
      try {
        return await run(folder, lab, bundle, launches)
      } finally {
        await lab.stop()
      }
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }
  if (optimized) {
    const { sampleOptimized } = await import('./measure-release.mjs')
    return sampleOptimized(site, verify)
  }
  if (measuring) {
    const { sample } = await import('./measure.mjs')
    return sample({ site, bundle, env, report, verify })
  }
  await verify(false, native ? macTest : webTest)
  await verify(true, native ? workspaceMac : workspaceWeb)
  return launches
}
