import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { inputs, port, stage } from './connected-mobile.mjs'
import { connectedAdapter } from './connected-source.mjs'

test('only standalone test identities and simulator platforms can enter a build', () => {
  for (const product of ['native-go', '../todos', 'toString', '', 'both'])
    assert.throws(() => inputs(product, 'ios'))
  for (const platform of ['device', 'macos', 'ios-device', ''])
    assert.throws(() => inputs('todos', platform))
})
for (const product of ['todos', 'reminders'])
  for (const platform of ['ios', 'android']) {
    test('stages isolated ' + product + ' on ' + platform, t => {
      const dir = mkdtempSync(join(tmpdir(), 'connected-'))
      t.after(() => rmSync(dir, { recursive: true, force: true }))
      const { files, bundle, sourceHash } = stage(dir, product, platform)
      assert.equal(bundle, 'app.vezham.' + product + '.lab')
      assert.equal(sourceHash, inputs(product, platform).sourceHash)
      assert.match(sourceHash, /^[a-f0-9]{64}$/)
      const manifest = JSON.parse(files['app.json'])
      assert.deepEqual(Object.keys(manifest.host), [platform])
      const adapter = readFileSync(join(dir, 'app.ts'), 'utf8')
      assert(adapter.includes("const origin = 'http://127.0.0.1:" + port + "'"))
      assert(!adapter.includes('LAB_ORIGIN'))
      if (product === 'todos') {
        assert(adapter.includes('const workspaceMode = true'))
        const template = readFileSync(
          join(
            import.meta.dirname,
            '../../../apps/todos-native/connected/app.ts.template'
          ),
          'utf8'
        )
        const legacy = connectedAdapter(
          template,
          product,
          'http://127.0.0.1:' + port,
          false
        )
        assert(legacy.includes('const workspaceMode = false'))
        assert.equal(
          adapter,
          legacy.replace('workspaceMode = false', 'workspaceMode = true')
        )
        for (const file of [
          'lab-session.ts',
          'generated/workspace.generated.ts'
        ]) {
          assert.equal(readFileSync(join(dir, file), 'utf8'), files[file])
        }
        assert(
          files['generated/workspace.generated.ts'].includes(
            '/api/v1/workspaces/{workspace}/mutations'
          )
        )
      } else {
        assert(!Object.hasOwn(files, 'lab-session.ts'))
        assert(!adapter.includes('workspaceMode'))
      }
      assert(!/Bearer |app\.vezham\.native\.go|https:\/\//i.test(adapter))
      assert(
        adapter.includes(
          "export const grants = 'sqlite.open ' + database + '\\nnet.fetch ' + origin"
        )
      )
      assert.throws(() => stage(dir, product, platform), /EEXIST/)
    })
  }

test('refuses ambiguous templates and external identity brokers', () => {
  const origin = 'http://127.0.0.1:' + port
  const source = "const origin = 'LAB_ORIGIN'\nconst workspaceMode = false"
  for (const invalid of [
    'http://localhost:48786',
    'https://example.org',
    origin + '/extra',
    'http://127.0.0.1:65536'
  ])
    assert.throws(() => connectedAdapter(source, 'todos', invalid, true))
  for (const invalid of [
    'LAB_ORIGIN',
    source + ' LAB_ORIGIN',
    source + ' const workspaceMode = false'
  ])
    assert.throws(() => connectedAdapter(invalid, 'todos', origin, true))
  assert.throws(() => connectedAdapter(source, 'reminders', origin, true))
})
