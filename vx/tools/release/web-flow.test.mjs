import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

const root = resolve(import.meta.dirname, '../../..')
const read = path => readFileSync(join(root, path), 'utf8')
const app = (folder, source = read) => {
  const file = name => source(folder + '/' + name)
  const project = JSON.parse(file('project.json'))
  assert.equal(project.projectType, 'application')
  assert.equal(parse(file('vx.app.yaml')).framework, 'tanstack')
  assert.ok(
    project.targets['metadata:generate'] && project.targets['routes:tanstack']
  )
  assert.match(
    file('vite.config.ts'),
    /from\s+['"]@vezham\/config\/presets\/app['"]/
  )
  assert.match(
    file('src/routes/__root.tsx'),
    /from\s+['"]@vezham\/react(?:\/layouts\/app)?['"]/
  )
  assert.match(file('src/app/shell.tsx'), /import\s+['"]\.\/global\.css['"]/)
  assert.match(
    file('src/app/global.css'),
    /@import\s+['"](?:\.\.\/)+packages\/vx\/styles['"]/
  )
  const tests = JSON.parse(source(folder + '-e2e/project.json'))
  assert.ok(tests.implicitDependencies.includes(project.name))
}

// vx-bot/NOTE: Detect a stock Nx or standalone Exact web scaffold even if it
// omitted vx.app.yaml. Include pending projects during local review.
test('web apps follow the @vx-cli/react:app template and use Vezham React and local CSS', () => {
  const nx = JSON.parse(read('nx.json'))
  assert.ok(nx.plugins.includes('@vx-cli/react'))
  assert.equal(nx.generators['@vx-cli/react'].application.cdnHost, 'self')
  const entries = execFileSync(
    'git',
    [
      'ls-files',
      '-coz',
      '--exclude-standard',
      '--',
      'apps*/*/package.json',
      'apps*/*/project.json',
      'apps*/*/vx.app.yaml'
    ],
    { cwd: root, encoding: 'utf8' }
  )
  const projects = new Set(
    entries
      .split('\0')
      .filter(Boolean)
      .map(path => dirname(path))
  )
  assert.ok(projects.has('apps-internals/react-playground'))
  for (const folder of projects) {
    if (folder.endsWith('-e2e') || folder === 'apps-internals/native-go')
      continue
    if (
      folder.endsWith('-native') &&
      existsSync(join(root, folder, 'vezham.json'))
    )
      continue
    try {
      app(folder)
    } catch (cause) {
      throw new Error(
        folder +
          ' must follow @vx-cli/react:app. See vx/handbooks/cli-template-baseline.md',
        { cause }
      )
    }
  }
})

test('a different renderer or a missing local stylesheet fails the web check', () => {
  for (const name of ['src/routes/__root.tsx', 'src/app/global.css']) {
    assert.throws(
      () =>
        app('apps-internals/react-playground', path =>
          path.endsWith('/' + name) ? '' : read(path)
        ),
      assert.AssertionError
    )
  }
})
