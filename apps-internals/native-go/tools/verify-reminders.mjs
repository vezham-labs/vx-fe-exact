import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

import { products, stage } from './previews.mjs'
import { verifyMacFixture } from './verify-mac-fixture.mjs'

await verifyMacFixture({
  fixture: 'reminders',
  stage: source => {
    stage(products.reminders, source)
    copyFileSync(
      join(products.reminders, 'app.test.contract'),
      join(source, 'app.test.contract')
    )
  },
  steps: 51,
  assertions: 20
})
