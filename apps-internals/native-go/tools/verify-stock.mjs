import { stageUsingLauncher } from './stock.mjs'
import { verifyMacFixture } from './verify-mac-fixture.mjs'

await verifyMacFixture({
  fixture: 'stock',
  stage: stageUsingLauncher,
  steps: 47,
  assertions: 19
})
