import assert from 'node:assert/strict'
import { join } from 'node:path'

import { digest } from '../../../vx/tools/native-kit/exact3-payload.mjs'
import { verifyNotesLaunches } from '../../../vx/tools/native-kit/exact3-probes.mjs'
import { withRecoveryCopy } from '../../../vx/tools/native-kit/exact3-recovery.mjs'
import { macTest } from './mac-test.mjs'

export const recoverRelease = (folder, proof) =>
  withRecoveryCopy(folder, proof, 'notes', async copy => {
    const binary = join(
      process.env.NOTES_MAC_APP,
      'Contents/MacOS/Vezham Notes'
    )
    const restore = digest(binary)
    const launches = await macTest(copy, { release: true })
    assert.equal(digest(binary), restore)
    const steps = verifyNotesLaunches(launches)
    return { restore, steps, launches }
  })
