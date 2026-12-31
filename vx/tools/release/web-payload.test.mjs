import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { checkWorkspace, webPayload } from '../native-kit/web-payload.mjs'

const fixture = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-release-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(join(root, '_shell.html'), '<html></html>')
  return root
}

for (const [name, script] of [
  ['react-jsx-dev-runtime.development-R7AfA_1b.js', 'export {}'],
  ['BaseTanStackRouterDevtoolsPanel-abcdefg-d59.js', 'export {}'],
  ['DevtoolsPanelComponent-Ex_2.js', 'export {}'],
  ['index-0.mjs', "import './react-jsx-dev-runtime.development-abc.js'"],
  [
    'index.js',
    'Download the React DevTools | React has detected a change in the order of Hooks'
  ]
]) {
  test('rejects development assets in ' + name, t => {
    const root = fixture(t)
    writeFileSync(join(root, name), script)
    assert.throws(
      () => webPayload(root),
      /Development runtime or developer tools/
    )
  })
}

test('requires one matching app identity when inspecting a pilot bundle', t => {
  const root = fixture(t)
  const inspect = () => webPayload(root, 'vezham-notes')
  assert.throws(inspect, /app identity/)
  const file = join(root, 'app.js')
  writeFileSync(file, 'const env={V_APP_ID:`notes-e2e`}')
  assert.throws(inspect, /app identity/)
  writeFileSync(file, 'const env={V_APP_ID:`vezham-notes`}')
  assert.equal(inspect().files.length, 2)
  writeFileSync(
    join(root, 'extra.js'),
    'const other={"V_APP_ID": "vezham-todos"}'
  )
  assert.throws(inspect, /app identity/)
})

test('allows ordinary code and compares scripts without normalizing them', t => {
  const root = fixture(t)
  const file = join(root, 'index.js')
  writeFileSync(file, 'export const title = "Download the React DevTools"')
  const before = webPayload(root)
  writeFileSync(file, 'export const title = "Product tools"')
  assert.notEqual(webPayload(root).normalized, before.normalized)
})

test('only route timestamps may differ between prerendered shells', t => {
  const root = fixture(t)
  const shell = (time, label) => {
    writeFileSync(
      join(root, '_shell.html'),
      label + ' $R[1]={i:"__root__\0",u:' + time + ',s:"success",ssr:!0}'
    )
    return webPayload(root)
  }
  const first = shell('1700000000000', 'one')
  const second = shell('1700000000001', 'one')
  assert.notEqual(first.raw, second.raw)
  assert.equal(first.normalized, second.normalized)
  assert.notEqual(second.normalized, shell('1700000000001', 'two').normalized)
})

test('workspace QA matches every deployed build to its own manifest', t => {
  const root = fixture(t)
  const project = name => {
    const app = join(root, name)
    const dir = join(app, '.output/public')
    mkdirSync(dir, { recursive: true })
    const config = join(app, 'project.json')
    writeFileSync(
      config,
      JSON.stringify({
        targets: { build: { outputs: ['{projectRoot}/.output'] } }
      })
    )
    writeFileSync(join(app, 'vx.app.yaml'), 'core: {id: vezham-' + name + '}')
    writeFileSync(join(dir, '_shell.html'), '<html></html>')
    writeFileSync(
      join(dir, 'index.js'),
      'const env={V_APP_ID:"vezham-' + name + '"}'
    )
    return config
  }
  const notes = project('notes')
  const todos = project('todos')
  const tests = join(root, 'project.json')
  writeFileSync(tests, '{"targets":{"e2e":{}}}')
  const inspect = () => checkWorkspace([tests, notes, todos])
  assert.doesNotThrow(inspect)
  const script = join(root, 'notes/.output/public/index.js')
  writeFileSync(script, 'const env={V_APP_ID:"vezham-todos"}')
  assert.throws(inspect, /app identity vezham-notes/)
  writeFileSync(script, 'export {}')
  assert.throws(inspect, /app identity vezham-notes/)
  for (const invalid of ['{}', 'core: {id: false}', 'core: {id: " "}']) {
    writeFileSync(join(root, 'notes/vx.app.yaml'), invalid)
    assert.throws(inspect, /Invalid core.id/)
  }
})
