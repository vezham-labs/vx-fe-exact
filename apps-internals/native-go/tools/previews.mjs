import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { discover, previewData } from './catalog.mjs'

export const home = fileURLToPath(new URL('../', import.meta.url))
export const json = path => JSON.parse(readFileSync(path, 'utf8'))
export const host = json(join(home, 'app.json'))
export const bundled = {
  todos: resolve(home, '../../apps/todos-native'),
  inventory: home
}
export const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export const pin = readFileSync(join(home, 'exact2.mjs'), 'utf8').match(
  /^const commit = "([0-9a-f]{40})";/m
)?.[1]

export const products = Object.freeze({
  inventory: home,
  ...discover(resolve(home, '../..'), pin)
})
export const checkout = (env = process.env) => {
  const dir = realpathSync(process.env.EXACT || join(home, '.exact/checkout'))
  const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
    env,
    encoding: 'utf8'
  }).trim()
  assert.equal(commit, pin, 'Native Go needs its pinned Exact checkout')
  assert.equal(host.id, 'app.vezham.native.go')
  assert.equal(host.id, host.app.id)
  return dir
}

export const checkReceipt = (receipt, plan, module) => {
  assert.equal(receipt.appId, host.id)
  assert.equal(
    receipt.grants,
    '',
    'A preview with grants needs a dedicated build'
  )
  assert.deepEqual(receipt.rustSources, [])
  assert.deepEqual(receipt.surfaces, {})
  assert.equal(receipt.backendOrigin, null)
  assert.deepEqual(receipt.androidPermissions, [])
  assert.deepEqual(receipt.grantSources, [])
  assert.equal(receipt.version, 1)
  assert.equal(receipt.abi, 1)
  assert.equal(receipt.plan.bytes, plan.length)
  assert.equal(receipt.module.bytes, module.length)
  assert.equal(receipt.module.sha256, hash(module))
  assert.equal(receipt.plan.sha256, hash(plan))
}

const controlRoot = resolve(home, '../../packages/vx/native')
export const controlFiles = source => {
  const path = join(source, 'app.contract')
  assert.equal(realpathSync(path), path, 'Linked Contract file')
  return /^use [^\n]+ from "@vx\/native(?:\/exact2)?"$/m.test(
    readFileSync(path, 'utf8')
  )
    ? ['package.json', 'index.contract'].map(name => join(controlRoot, name))
    : []
}
// vx-bot/NOTE: Only the worker's private Contract package is available. Transfers never supply dependency paths or package manifests.
export const stageControls = source => {
  for (const name of ['package.json', 'index.contract']) {
    const path = join(controlRoot, name)
    assert.equal(
      realpathSync(path),
      path,
      'Linked control files are unsupported'
    )
  }
  const manifest = json(join(controlRoot, 'package.json'))
  assert.equal(manifest.name, '@vx/native')
  assert.equal(manifest.private, true)
  assert.equal(manifest.exports['./exact2'], './index.contract')
  assert(manifest.files.includes('index.contract'))
  const installed = join(source, 'node_modules/@vx/native')
  mkdirSync(installed, { recursive: true })
  // vx-bot/NOTE: Old previews can use the pre-migration import. Never load Exact 3 syntax into the rollback host.
  writeFileSync(
    join(installed, 'package.json'),
    JSON.stringify({
      name: manifest.name,
      version: manifest.version,
      private: true,
      exports: { '.': './index.contract', './exact2': './index.contract' }
    }),
    { flag: 'wx' }
  )
  copyFileSync(
    join(controlRoot, 'index.contract'),
    join(installed, 'index.contract')
  )
}

// vx-bot/NOTE: Bake the original product sources under the host identity. Never edit a generated receipt.
export const stage = (source, dir) => {
  const manifest = json(join(source, 'app.json'))
  const tsconfig = json(join(source, 'tsconfig.json'))
  const app = structuredClone(host)
  const rebase = path => relative(dir, resolve(source, path))
  if (manifest.typescript?.sources) {
    const roots = Object.entries(manifest.typescript.sources).map(
      ([key, path]) => [key, rebase(path)]
    )
    app.typescript = { sources: Object.fromEntries(roots) }
  }
  const paths = tsconfig.compilerOptions.paths || {}
  for (const [name, files] of Object.entries(paths))
    paths[name] = files.map(rebase)
  delete tsconfig.references
  mkdirSync(dir)
  if (controlFiles(source).length) stageControls(dir)
  const adapter = join(source, previewData(source))
  assert.equal(
    realpathSync(adapter),
    adapter,
    'Preview data must be a regular file'
  )
  copyFileSync(adapter, join(dir, 'app.ts'))
  copyFileSync(join(source, 'app.contract'), join(dir, 'app.contract'))
  writeFileSync(join(dir, 'app.json'), JSON.stringify(app))
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(tsconfig))
}

export const compiler = async exact => {
  const load = script =>
    import(pathToFileURL(join(exact, 'scripts', script)).href)
  const { appleBakeTool } = await load('linked-plan.mjs')
  const { developmentBuildEnv } = await load('app.mjs')
  const env = developmentBuildEnv()
  return { baker: appleBakeTool(env), env }
}

export const bake = async (exact, platform, target, out) => {
  const { baker, env } = await compiler(exact)
  mkdirSync(out, { recursive: true })
  const tmp = mkdtempSync(join(out, 'work-'))
  try {
    for (const [key, source] of Object.entries(bundled)) {
      const input = join(tmp, key)
      const output = input + '-compiled'
      stage(source, input)
      execFileSync(
        baker,
        [input, '--out', output, '--platform', platform, '--target', target],
        { env, stdio: ['ignore', 'ignore', 'inherit'] }
      )
      const receipt = json(join(output, 'app.module.json'))
      checkReceipt(
        receipt,
        readFileSync(join(output, 'app.plan')),
        readFileSync(join(output, 'app.hbc'))
      )
      const preview = join(out, key)
      mkdirSync(preview, { recursive: true })
      for (const file of ['app.plan', 'app.hbc', 'app.module.json'])
        copyFileSync(join(output, file), join(preview, file))
      console.log('Baked', key, receipt.appId, receipt.plan.sha256)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
