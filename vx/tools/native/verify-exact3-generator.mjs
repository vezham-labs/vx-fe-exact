import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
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
import { dirname, join, resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

import {
  indexPath,
  macCatalog
} from '../../../apps-internals/native-go/tools/exact3/projects.mjs'
import { sources } from '../../../apps-internals/native-go/tools/exact3/source.mjs'
import { buildPlan, registry } from '../native-kit/registry.mjs'

const workspace = resolve(import.meta.dirname, '../../..')
const modules = join(workspace, 'node_modules')
const nx = join(
  modules,
  'nx',
  JSON.parse(readFileSync(join(modules, 'nx/package.json'), 'utf8')).bin.nx
)
const folder = mkdtempSync(join(realpathSync(tmpdir()), 'vx-generator3-'))
const path = file => join(folder, file)
const read = file => readFileSync(path(file), 'utf8')
const json = file => JSON.parse(read(file))
const write = (file, data) => {
  mkdirSync(dirname(path(file)), { recursive: true })
  writeFileSync(path(file), data)
}

const generate = (args, conflict = false, generator = 'app') =>
  localNx(
    ['g', '@vx-cli/native:' + generator, ...args, '--no-interactive'],
    conflict
  )
const localNx = (args, conflict = false) => {
  const result = spawnSync(process.execPath, [nx, ...args], {
    cwd: folder,
    encoding: 'utf8',
    // vx-bot/NOTE: The web target also compiles the app and starts Chromium.
    timeout: args[0] === 'run' ? 300000 : 120000,
    env: {
      ...process.env,
      NX_DAEMON: 'false',
      NX_NO_CLOUD: 'true',
      NX_WORKSPACE_DATA_DIRECTORY: path('.nx/workspace-data'),
      NX_CACHE_DIRECTORY: path('.nx/cache'),
      NX_ISOLATE_PLUGINS: 'false',
      EXACT: path('no-legacy-sdk')
    }
  })
  if (result.error) throw result.error
  const text = stripVTControlCharacters(result.stdout + result.stderr)
  if (conflict) {
    assert.notEqual(result.status, 0)
    assert.match(text, conflict)
  } else assert.equal(result.status, 0, text)
  // vx-bot/NOTE: The JSON descriptor is on stdout. Node writes color warnings to stderr.
  return stripVTControlCharacters(result.stdout)
}

const register = (args, dry = false) =>
  generate([...args, ...(dry ? ['--dry-run'] : [])], false, 'register')

try {
  // vx-bot/NOTE: No existing projects or customer data enter this temporary workspace.
  symlinkSync(modules, path('node_modules'))
  for (const file of [
    'apps-internals/native-go/tools/catalog.mjs',
    'vx/tools/native-kit/catalog.mjs',
    'apps-internals/native-go/tools/exact3/projects.mjs',
    'vx/tools/native-kit/registry.mjs',
    'apps-internals/native-go/tools/exact3/dev.mjs',
    'vx/tools/native-kit/testing/jobs.mjs',
    'vx/tools/native/exact3-product.mjs',
    'vx/tools/native-kit/exact3.mjs',
    'vx/tools/native-kit/exact3-runtime.mjs',
    'vx/tools/native-kit/exact3-stage.mjs',
    'vx/tools/native-kit/exact3-android-libs.mjs',
    'vx/tools/native-kit/exact3-android-libs.json',
    'packages/vx/native/exact3/index.contract',
    'packages/vx/native/exact3/controls.contract',
    'packages/vx/native/exact3/controls.web.contract',
    'tsconfig.base.json'
  ]) {
    mkdirSync(dirname(path(file)), { recursive: true })
    copyFileSync(join(workspace, file), path(file))
  }
  write(
    'package.json',
    JSON.stringify({ name: 'vx-generator-check', private: true })
  )
  write('tsconfig.json', '{"files":[],"references":[]}')
  write(indexPath, '[]')
  const hostPkg = 'apps-internals/native-go/package.json'
  write(
    hostPkg,
    JSON.stringify({
      name: 'native-go',
      private: true,
      nx: { implicitDependencies: [] }
    })
  )
  write('nx.json', '{"analytics":false}')
  const globs = readFileSync(join(workspace, 'pnpm-workspace.yaml'), 'utf8')
    .split('\ncatalog:')[0]
    .split('\n#')[0]
  write('pnpm-workspace.yaml', globs + '\nverifyDepsBeforeRun: false\n')

  const args = ['check-ins-native', '--withWeb', '--displayName=Team Check Ins']
  const app = 'apps/check-ins-native'
  const web = 'apps/check-ins'
  const pkg = 'packages/vx/products/check-ins'
  generate([...args, '--dry-run'])
  for (const dir of [app, web, web + '-e2e', pkg])
    assert(!existsSync(path(dir)))
  generate(args)
  const manifest = json(app + '/exact3/app.json')
  assert.equal(manifest.app.id, 'app.vezham.check-ins')
  assert.equal(manifest.host.android.applicationId, 'app.vezham.check_ins')
  assert.deepEqual(manifest.host.ios.deviceFamily, ['iphone', 'ipad'])
  assert.equal(json(pkg + '/package.json').name, '@vx/check-ins')
  for (const name of [web, app])
    assert.equal(
      json(name + '/package.json').dependencies['@vx/check-ins'],
      'workspace:*'
    )
  const native = json(app + '/package.json')
  assert.equal(native.scripts.preview, undefined)
  assert.equal(
    native.scripts['check-native'],
    'node ../../vx/tools/native/exact3-product.mjs macos check'
  )
  assert.equal(
    native.scripts['check-web'],
    'node ../../vx/tools/native/exact3-product.mjs web check'
  )
  assert.equal(
    native.scripts.mac,
    'node ../../vx/tools/native/exact3-product.mjs macos run'
  )
  assert.equal(native.scripts['test-mac'], native.scripts['test-exact3-mac'])
  assert(!native.nx.tags.includes('native-go:preview'))
  assert(!existsSync(path(app + '/exact.mjs')))
  assert.match(read(app + '/exact3/app.ts'), /from '@vx\/check-ins'/)
  assert.match(read(web + '/src/pages/home/index.tsx'), /from '@vx\/check-ins'/)
  assert(
    json(web + '/tsconfig.app.json').compilerOptions.types.includes(
      '@tanstack/react-start'
    )
  )
  for (const target of ['test', 'typecheck']) {
    const deps = json(web + '/project.json').targets[target].dependsOn
    assert(
      deps.includes('metadata:generate') && deps.includes('routes:tanstack')
    )
  }
  assert(existsSync(path(web + '-e2e/src/counter.test.ts')))
  if (process.argv.includes('--mac')) {
    for (const [target, host] of [
      ['check-native', 'macos'],
      ['check-web', 'web']
    ]) {
      const output = localNx([
        'run',
        'check-ins-native:' + target,
        '--skipNxCache',
        '--outputStyle=static'
      ])
      assert(
        output.includes('PASS Exact 3 strict check check-ins ' + host),
        output
      )
    }
    const webResult = localNx([
      'run',
      'check-ins-native:test-web',
      '--skipNxCache',
      '--outputStyle=static'
    ])
    for (const mode of ['engine', 'browser'])
      assert.equal(
        webResult.split('PASS web ' + mode + ' ').length - 1,
        2,
        webResult
      )
    console.log(
      'PASS generated Contract and shared rules in two engine and two Chromium cases'
    )
  }
  const definition = read(app + '/vezham.json')
  assert.equal(JSON.parse(definition).shared, '@vx/check-ins')
  const prior = structuredClone(native)
  prior.scripts['check-native'] = prior.scripts['check-web']
  delete prior.scripts['check-web']
  write(app + '/package.json', JSON.stringify(prior))
  rmSync(path(app + '/vezham.json'))
  generate(['check-ins', '--dry-run'], false, 'migrate')
  assert(!existsSync(path(app + '/vezham.json')))
  generate(['check-ins'], false, 'migrate')
  assert.deepEqual(json(app + '/package.json'), native)
  assert.deepEqual(json(app + '/vezham.json'), JSON.parse(definition))
  const upgraded = read(app + '/package.json')
  generate(['check-ins'], false, 'migrate')
  assert.equal(read(app + '/package.json'), upgraded)
  console.log('PASS upgrade, dry run and repeat migration')
  const view = app + '/exact3/app.contract'
  const changed = read(view).replace('Team Check Ins', 'My check ins')
  assert.notEqual(read(view), changed)
  write(view, changed)
  generate(args, /Native app already exists/)
  assert.equal(read(view), changed)
  console.log(
    'PASS paired Exact 3 generation, dry run, rules, clean checkout targets and collision protection'
  )

  const entry = 'packages/vx/products/calendar/src/index.ts'
  write(
    'packages/vx/products/calendar/package.json',
    '{"name":"@vx/calendar","private":true,"version":"1.0.0"}'
  )
  write(entry, 'export const original = 7')
  const options = ['calendar', '--category=internal', '--directory=ops/device']
  generate([...options, '--dry-run'])
  generate(options)
  assert.equal(read(entry), 'export const original = 7')
  const grouped = 'apps-internals/ops/device/calendar-native'
  const command = json(grouped + '/package.json').scripts['test-web']
  assert.equal(
    command,
    'node ../../../../vx/tools/native/exact3-product.mjs web'
  )
  assert(!existsSync(path('apps-internals/ops/device/calendar')))
  console.log('PASS grouped native app with existing rules preserved')

  // vx-bot/NOTE: The CLI receives generated rows only. A fresh catalog
  // must still protect the identity of the installed Notes adapter.
  const appFile = app + '/exact3/app.json'
  const definitionFile = app + '/vezham.json'
  const originalManifests = [read(appFile), read(definitionFile)]
  const identity = 'app.vezham.notes.exact3'
  const duplicate = json(appFile)
  duplicate.app.id = identity
  duplicate.host.android.applicationId = identity
  write(appFile, JSON.stringify(duplicate))
  write(
    definitionFile,
    JSON.stringify({
      ...json(definitionFile),
      applicationId: identity,
      androidApplicationId: identity
    })
  )
  const protectedFiles = [
    appFile,
    definitionFile,
    app + '/package.json',
    indexPath,
    hostPkg
  ]
  const snapshot = protectedFiles.map(read)
  generate(
    ['check-ins-native'],
    /Duplicate or reserved application ID/,
    'register'
  )
  assert.deepEqual(protectedFiles.map(read), snapshot)
  write(appFile, originalManifests[0])
  write(definitionFile, originalManifests[1])
  console.log(
    'PASS rejected a reserved Notes ID before changing any registration files'
  )

  const before = macCatalog(folder)
  const preview = 'dev'
  for (const [spec, dir] of [
    [['check-ins-native'], app],
    [options, grouped]
  ]) {
    const name = dir + '/package.json'
    const registeredInputs = () => [read(name), read(indexPath), read(hostPkg)]
    const previous = registeredInputs()
    const plan = register(spec, true)
    assert(
      plan.includes(name) && plan.includes(indexPath) && plan.includes(hostPkg),
      plan
    )
    assert.deepEqual(registeredInputs(), previous)
    register(spec)
    const next = registeredInputs()
    register(spec)
    assert.deepEqual(registeredInputs(), next)
    const registered = json(name)
    const descriptor = JSON.parse(
      localNx(['show', 'project', registered.name, '--json'])
    )
    assert.equal(descriptor.root, dir)
    assert.equal(registered.scripts.dev, registered.scripts['dev-exact3-mac'])
    assert.equal(registered.scripts.preview, registered.scripts.dev)
    const resolved = descriptor.targets[preview]
    assert.equal(resolved.cache, false)
    assert.equal(resolved.continuous, true)
    assert.equal(resolved.options.script, preview)
    assert.equal(
      registered.scripts[preview],
      'node ' +
        '../'.repeat(dir.split('/').length) +
        'apps-internals/native-go/tools/exact3/dev.mjs'
    )
    assert.deepEqual(registered.nx.targets[preview], {
      cache: false,
      continuous: true
    })
    assert(!registered.nx.tags.includes('native-go:preview'))
  }
  // vx-bot/NOTE: Exercise the same product reader and targets as CI against generated apps.
  for (const file of [
    'apps/todos-native/exact3/connected/app.json',
    'apps/todos-native/vezham.json',
    'apps/notes-native/exact3/app.json',
    'apps/notes-native/vezham.json'
  ]) {
    write(file, readFileSync(join(workspace, file), 'utf8'))
  }
  const registeredRows = registry(folder)
  for (const key of ['check-ins', 'calendar']) {
    const definition = registeredRows.find(row => row.name === key)
    assert.equal(definition.owner, 'vezham-native')
    assert.equal(definition.adapter, 'isolated')
    const project = key + '-native'
    const jobs = buildPlan(registeredRows, { product: key }).include
    assert.equal(jobs.length, 4)
    const projectConfig = JSON.parse(
      localNx(['show', 'project', project, '--json'])
    )
    for (const { target } of jobs)
      assert(projectConfig.targets[target], project + ':' + target)
  }
  console.log(
    'PASS generated paired and grouped products expose all eight platform jobs'
  )
  const expected = ['check-ins-native', 'calendar-native']
  assert.deepEqual(json(hostPkg).nx.implicitDependencies, expected)
  const host = JSON.parse(localNx(['show', 'project', 'native-go', '--json']))
  assert.deepEqual(host.implicitDependencies, expected)
  const staleHost = json(hostPkg)
  staleHost.nx.implicitDependencies = ['check-ins-native']
  write(hostPkg, JSON.stringify(staleHost))
  register(options)
  assert.deepEqual(json(hostPkg).nx.implicitDependencies, expected)
  console.log(
    'PASS Native Go depends on both registered Nx products and repairs missing edges'
  )
  assert(!before.allows('check-ins'))
  const catalog = macCatalog(folder)
  assert.deepEqual(catalog.keys, ['check-ins', 'calendar'])
  assert.equal(catalog.path('calendar'), path(grouped))
  assert.equal(read(view), changed)
  assert.equal(read(entry), 'export const original = 7')
  const files = sources('check-ins', catalog)
  assert.equal(files['rules/index.ts'], read(pkg + '/src/index.ts'))
  const ui = 'packages/vx/native/exact3/'
  assert.equal(files['ui.contract'], read(ui + 'index.contract'))
  assert.equal(files['controls.contract'], read(ui + 'controls.contract'))
  assert(!Object.hasOwn(files, 'controls.web.contract'))
  assert.match(files['app.contract'], /PrimaryAction/)
  assert(!Object.hasOwn(sources('calendar', catalog), 'rules/index.ts'))
  assert.equal(
    JSON.parse(files['app.json']).app.id,
    'app.vezham.native.go.exact3'
  )
  console.log(
    'PASS registered two Exact 3 Mac projects with dry runs, repeat registration and a frozen launch list'
  )
  if (process.argv.includes('--mac')) {
    const { verifyRegistered } =
      await import('../../../apps-internals/native-go/tools/exact3/verify-registered.mjs')
    await verifyRegistered({
      catalog,
      write,
      read,
      view,
      rules: pkg + '/src/index.ts'
    })
  }
  const finance = ['expenses', '--category=app', '--directory=finance']
  const spec = [
    ...finance,
    '--withWeb',
    '--template=connected',
    '--owner=finance'
  ]
  const nativeRoot = 'apps/finance/expenses-native'
  const model = 'packages/vx/products/expenses'
  generate([...spec, '--dry-run'])
  assert(!existsSync(path(nativeRoot)))
  generate(spec)
  const release = json(nativeRoot + '/vezham.json')
  assert.equal(release.owner, 'finance')
  assert.equal(release.schema, 2)
  assert.equal(release.applicationId, 'app.vezham.expenses')
  assert.equal(release.preview, 'isolated')
  assert.deepEqual(release.runtimeGrants, [])
  const filesToKeep = [
    nativeRoot + '/exact3/app.ts',
    'apps/finance/expenses/src/pages/home/index.tsx',
    model + '/src/index.ts',
    model + '/src/connected.ts'
  ]
  for (const file of filesToKeep)
    write(file, read(file) + '\n// vx-bot/NOTE: Product edit.\n')
  filesToKeep.push(nativeRoot + '/vezham.json', nativeRoot + '/exact3/app.json')
  const preserved = filesToKeep.map(read)
  generate(spec, /Native app already exists/)
  for (const dry of [true, false, false]) {
    register(finance, dry)
    generate([...finance, ...(dry ? ['--dry-run'] : [])], false, 'migrate')
    assert.deepEqual(filesToKeep.map(read), preserved)
  }
  assert.equal(
    buildPlan(registry(folder), { product: 'expenses' }).include.length,
    4
  )
  assert.equal(
    sources('expenses', macCatalog(folder))['rules/index.ts'],
    read(model + '/src/index.ts')
  )
  const run = spawnSync(
    process.execPath,
    [join(modules, 'vitest/vitest.mjs'), 'run', '--config', 'vitest.config.ts'],
    { cwd: path(model), encoding: 'utf8', timeout: 60000 }
  )
  assert.equal(run.status, 0, run.stdout + run.stderr)
  console.log(
    'PASS grouped connected Expenses, paired UI, four jobs, host replay, custom edits and IDs preserved'
  )
} finally {
  rmSync(folder, { recursive: true, force: true })
}
