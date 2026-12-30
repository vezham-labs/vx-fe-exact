import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, realpathSync, symlinkSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../../..')
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const registry = json(join(root, 'vx/tools/native/ios-projects.json'))

export const standaloneProject = project => {
  assert(
    /^[a-z][a-z0-9-]*-native$/.test(project) &&
      Object.hasOwn(registry, project),
    'Unknown native project'
  )
  const dir = join(root, 'apps', project)
  const manifest = json(join(dir, 'app.json'))
  assert.equal(manifest.id, registry[project].bundle)
  assert.equal(manifest.app.id, manifest.id)
  assert.equal(json(join(dir, 'package.json')).name, project)
  const exact = read(join(dir, 'exact2.mjs')).match(
    /^const commit = "([a-f0-9]{40})";/m
  )?.[1]
  assert.match(exact, /^[a-f0-9]{40}$/)
  assert.equal(exact, registry[project].exact, 'Unapproved Exact revision')
  return { project, exact, bundle: manifest.id }
}

// vx-bot/NOTE: Native Go stages its stock suite from a template separate from its inventory fixture.
export const suiteName = project => {
  const path =
    project === 'native-go'
      ? join(
          root,
          'apps-internals/native-go/tools/stock/app.test.contract.template'
        )
      : join(
          root,
          'apps',
          standaloneProject(project).project,
          'app.test.contract'
        )
  const titles = read(path)
    .split(/\r?\n/)
    .filter(line => line.startsWith('test '))
  assert.equal(titles.length, 1, 'Only one portable smoke test is supported')
  const name = titles[0].match(/^test "([^"]+)"$/)?.[1]
  assert(name, 'Expected one named Contract scenario')
  return name
}

// vx-bot/NOTE: Native runners only need the local Contract library. Keep registry credentials out of these jobs.
export const linkNotesLibrary = workspace => {
  const app = join(workspace, 'apps/notes-native')
  const lib = join(workspace, 'packages/vx/native')
  assert.equal(
    json(join(app, 'package.json')).dependencies['@vx/native'],
    'workspace:*'
  )
  assert.equal(json(join(lib, 'package.json')).name, '@vx/native')
  const parent = join(app, 'node_modules/@vx')
  const target = join(parent, 'native')
  mkdirSync(parent, { recursive: true })
  try {
    symlinkSync(relative(parent, lib), target, 'dir')
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  assert.equal(realpathSync(target), realpathSync(lib))
  assert.equal(
    realpathSync(join(target, 'index.contract')),
    join(realpathSync(lib), 'index.contract')
  )
}
if (import.meta.main) linkNotesLibrary(root)
