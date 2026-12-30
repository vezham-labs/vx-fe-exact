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
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

import { generatorFamilies } from './lab/jobs.mjs'
import { checkout, home, json } from './previews.mjs'
import { toolEnvironment } from './worker.mjs'

const paired = process.argv.includes('--paired')
const repo = resolve(home, '../..')
const modules = join(repo, 'node_modules')
const nx = join(modules, 'nx', json(join(modules, 'nx/package.json')).bin.nx)
const sandbox = mkdtempSync(join(realpathSync(tmpdir()), 'vx-generator-'))
try {
  const shell = join(sandbox, 'apps-internals/native-go')
  const read = file => readFileSync(file, 'utf8')
  mkdirSync(join(shell, 'dist'), { recursive: true })
  for (const file of ['exact2.mjs', 'app.json'])
    copyFileSync(join(home, file), join(shell, file))
  cpSync(join(home, 'tools'), join(shell, 'tools'), { recursive: true })
  symlinkSync(join(home, 'dist/macos'), join(shell, 'dist/macos'))
  symlinkSync(modules, join(sandbox, 'node_modules'))
  copyFileSync(
    join(repo, 'tsconfig.base.json'),
    join(sandbox, 'tsconfig.base.json')
  )
  writeFileSync(
    join(sandbox, 'package.json'),
    JSON.stringify({
      name: 'native-test',
      private: true,
      ...(paired
        ? {
            devDependencies: {
              vitest: json(join(modules, 'vitest/package.json')).version
            }
          }
        : {})
    })
  )
  if (paired)
    copyFileSync(join(repo, 'pnpm-lock.yaml'), join(sandbox, 'pnpm-lock.yaml'))
  writeFileSync(
    join(sandbox, 'nx.json'),
    JSON.stringify({ analytics: false, plugins: paired ? ['@nx/vitest'] : [] })
  )
  writeFileSync(join(sandbox, 'tsconfig.json'), '{"files":[],"references":[]}')
  // vx-bot/NOTE: Exercise the real workspace globs with installed tools. The disposable workspace has no dependencies to install.
  const globs = read(join(repo, 'pnpm-workspace.yaml')).split('\ncatalog:')[0]
  writeFileSync(
    join(sandbox, 'pnpm-workspace.yaml'),
    globs + '\nverifyDepsBeforeRun: false\n'
  )
  const env = {
    ...toolEnvironment(),
    EXACT: checkout(),
    EXACT_FEEDBACK: '0',
    VX_GO_CHECK: '1',
    NX_DAEMON: 'false',
    NX_NO_CLOUD: 'true',
    NX_ISOLATE_PLUGINS: 'false'
  }
  const run = (...args) =>
    stripVTControlCharacters(
      execFileSync(process.execPath, [nx, ...args], {
        env,
        cwd: sandbox,
        encoding: 'utf8',
        timeout: 120000
      })
    )
  const project = 'field-notes-native'
  const args = [
    project,
    '--category=internal',
    '--directory=ops/mobile',
    '--no-exact3',
    '--no-interactive'
  ]
  const app = join(sandbox, 'apps-internals/ops/mobile', project)
  const shared = join(sandbox, 'packages/vx/products/field-notes')
  const generation = paired
    ? [...args, '--withWeb', '--displayName=Vezham Field Notes']
    : args
  const web = join(sandbox, 'apps-internals/ops/mobile/field-notes')
  run('g', '@vx-cli/native:app', ...generation, '--dry-run')
  assert(!existsSync(web) && !existsSync(web + '-e2e'))
  assert(!existsSync(app) && !existsSync(shared))
  run('g', '@vx-cli/native:app', ...generation)
  const file = join(app, 'package.json')
  const expected = json(file)
  assert.equal(json(join(app, 'app.json')).app.id, 'app.vezham.field-notes')
  assert.equal(json(join(shared, 'package.json')).name, '@vx/field-notes')
  const nxProject = JSON.parse(run('show', 'project', project, '--json'))
  assert.deepEqual(
    Object.keys(nxProject.targets.preview.configurations).sort(),
    ['android', 'duo', 'ipad', 'iphone', 'macos']
  )
  const unregistered = json(file)
  delete unregistered.scripts.dev
  delete unregistered.nx.targets.dev
  delete unregistered.nx.targets.preview
  unregistered.nx.tags = ['category:internal']
  writeFileSync(file, JSON.stringify(unregistered))
  run('g', '@vx-cli/native:register', ...args)
  assert.deepEqual(json(file), expected)
  const registered = read(file)
  run('g', '@vx-cli/native:register', ...args)
  assert.equal(read(file), registered)
  run('run', project + ':check-native', '--output-style=static')
  if (paired) {
    assert.equal(json(join(app, 'app.json')).app.name, 'Vezham Field Notes')
    const manifest = json(join(web, 'package.json'))
    assert.equal(manifest.name, 'field-notes')
    assert.equal(manifest.dependencies['@vx/field-notes'], 'workspace:*')
    const config = json(join(web, 'tsconfig.app.json'))
    assert.equal(config.compilerOptions.outDir, './out-tsc/app')
    assert(
      config.references.some(
        ref => resolve(web, ref.path) === join(shared, 'tsconfig.lib.json')
      )
    )
    assert.equal(
      json(join(web + '-e2e', 'project.json')).name,
      'field-notes-e2e'
    )
    const testSettings = read(join(web + '-e2e', '.env'))
    assert.doesNotMatch(testSettings, /^V_APP_ID=/m)
    assert.match(testSettings, /^PRE_PORT=\d+/m)
    const refs = json(join(sandbox, 'tsconfig.json')).references.map(ref =>
      resolve(sandbox, ref.path)
    )
    for (const dir of [web, web + '-e2e', shared])
      assert.equal(refs.filter(r => r === dir).length, 1)
    run('run', '@vx/field-notes:test', '--skipNxCache', '--output-style=static')
  } else
    assert.match(
      run('run', project + ':preview:macos', '--output-style=static'),
      /Live field-notes 1/
    )
  // vx-bot/NOTE: Exercise the generated fixture only when a maintainer selects a prepared lab.
  const selection = !paired && process.env.VX_GENERATOR_LAB
  if (selection) {
    const families = generatorFamilies(selection)
    for (const name of [
      'VX_LAB_ADDRESS',
      'VX_LAB_PORT',
      'VX_LAB_TLS',
      'VX_LAB_KITS',
      'VX_LAB_BAKER'
    ]) {
      if (process.env[name]) env[name] = process.env[name]
    }
    const reports = join(home, 'dist/lab')
    mkdirSync(reports, { recursive: true })
    symlinkSync(reports, join(shell, 'dist/lab'))
    for (const family of families) {
      const args = [
        'run',
        project + ':preview:' + family,
        '--output-style=stream'
      ]
      execFileSync(process.execPath, [nx, ...args], {
        env: { ...env, VX_LAB_VERIFY: '1' },
        cwd: sandbox,
        stdio: 'inherit',
        timeout: 960000
      })
    }
  }
  // vx-bot/NOTE: Simulate edits made after scaffolding in the disposable workspace.
  const view = join(app, 'app.contract')
  const rules = join(shared, 'src/index.ts')
  writeFileSync(view, read(view) + '\n// Product-owned view\n')
  writeFileSync(rules, read(rules) + '\nexport const teamLabel = "Research"\n')
  const owned = [
    file,
    view,
    rules,
    join(app, 'app.ts'),
    join(app, 'app.json'),
    join(shared, 'package.json'),
    ...(paired
      ? [
          join(web, 'package.json'),
          join(web, 'tsconfig.app.json'),
          join(web + '-e2e', 'project.json')
        ]
      : [])
  ]
  const snapshot = () => owned.map(read)
  const state = snapshot()
  assert.throws(
    () => run('g', '@vx-cli/native:app', ...generation),
    error =>
      stripVTControlCharacters(
        String(error.stdout) + String(error.stderr)
      ).includes('Native app already exists')
  )
  assert.deepEqual(snapshot(), state)
  run('g', '@vx-cli/native:register', ...args)
  assert.deepEqual(snapshot(), state)
  console.log(
    paired
      ? 'Verified a paired React, Playwright and Exact app, shared package tests, dry run, Nx references, targets and registration.'
      : 'Verified dry run, nested app, shared rules, registration, all five targets, live macOS launch and preservation of product-owned edits.'
  )
} finally {
  rmSync(sandbox, { recursive: true, force: true })
}
