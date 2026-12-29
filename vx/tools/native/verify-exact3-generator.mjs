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

const generate = (args, conflict = false) => {
  const result = spawnSync(
    process.execPath,
    [nx, 'g', '@vx-cli/native:app', ...args, '--exact3', '--no-interactive'],
    {
      cwd: folder,
      encoding: 'utf8',
      timeout: 120000,
      env: {
        ...process.env,
        NX_DAEMON: 'false',
        NX_NO_CLOUD: 'true',
        NX_WORKSPACE_DATA_DIRECTORY: path('.nx/workspace-data'),
        NX_CACHE_DIRECTORY: path('.nx/cache'),
        NX_ISOLATE_PLUGINS: 'false',
        EXACT: path('no-legacy-sdk')
      }
    }
  )
  if (result.error) throw result.error
  const text = stripVTControlCharacters(result.stdout + result.stderr)
  if (conflict) {
    assert.notEqual(result.status, 0)
    assert.match(text, /Native app already exists/)
  } else assert.equal(result.status, 0, text)
}

try {
  // vx-bot/NOTE: Use the linked CLI and real React generator in a disposable Nx tree. No link to the old launcher, account data or Native Go binary.
  symlinkSync(modules, path('node_modules'))
  for (const file of [
    'apps-internals/native-go/tools/catalog.mjs',
    'apps-internals/native-go/tools/lab/jobs.mjs',
    'vx/tools/native/exact3-product.mjs',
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
  const view = app + '/exact3/app.contract'
  const changed = read(view).replace('Team Check Ins', 'My check ins')
  assert.notEqual(read(view), changed)
  write(view, changed)
  generate(args, true)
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
  generate(['calendar', '--category=internal', '--directory=ops/device'])
  assert.equal(read(entry), 'export const original = 7')
  const grouped = 'apps-internals/ops/device/calendar-native'
  const command = json(grouped + '/package.json').scripts['test-exact3-web']
  assert.equal(
    command,
    'node ../../../../vx/tools/native/exact3-product.mjs web'
  )
  assert(!existsSync(path('apps-internals/ops/device/calendar')))
  console.log('PASS grouped native app with existing rules preserved')
} finally {
  rmSync(folder, { recursive: true, force: true })
}
