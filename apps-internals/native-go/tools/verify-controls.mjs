import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { home, json } from './previews.mjs'
import { verifyMacFixture } from './verify-mac-fixture.mjs'

// vx-bot/NOTE: Stage only the private package's exported files in a fresh consumer.
const stage = source => {
  const root = resolve(home, '../../packages/vx/native')
  const manifest = json(join(root, 'package.json'))
  assert.equal(manifest.name, '@vx/native')
  assert.equal(manifest.private, true)
  assert.deepEqual(manifest.files, ['index.contract'])
  assert.equal(manifest.exports['.'], './index.contract')
  const installed = join(source, 'node_modules/@vx/native')
  mkdirSync(installed, { recursive: true })
  for (const name of ['package.json', ...manifest.files])
    copyFileSync(join(root, name), join(installed, name))
  for (const name of ['app.json', 'tsconfig.json'])
    copyFileSync(join(home, name), join(source, name))
  for (const name of ['app.contract', 'app.test.contract', 'app.ts'])
    copyFileSync(join(root, 'catalog', name + '.template'), join(source, name))
}
await verifyMacFixture({
  fixture: 'controls',
  stage,
  steps: 21,
  assertions: 11
})
