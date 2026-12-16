import { copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { home, stageControls } from './previews.mjs'
import { verifyMacFixture } from './verify-mac-fixture.mjs'

// vx-bot/NOTE: Stage only the private package's exported files in a fresh consumer.
const stage = source => {
  const root = resolve(home, '../../packages/vx/native')
  stageControls(source)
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
