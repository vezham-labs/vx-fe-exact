import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { hash } from '../native-kit/exact3-payload.mjs'

// vx-bot/NOTE: The pinned Exact builder now enforces offline policy itself.
// Bind the evidence to the reviewed builder, manifest and signed-APK checks.
const files = {
  'build.sh':
    'ac75ddce05c78326b31872de8725cd69bab4b4c0959013741da851c9ce7b0e56',
  'offline.sh':
    'fc3d2cb91e5db322afa421fa5f2b831c6fc317b251318dc6dca0e543c444cb18',
  'package-apk.sh':
    '7ae4353f766b64b8ccc6417a5ec9caf6dac2697da65d4d1137ff821564e69091'
}
export const offlineDigest = hash(JSON.stringify({ flag: '--offline', files }))

export const verifyOfflineBuilder = (exact, bundle) => {
  assert.equal(bundle, 'app.vezham.crm')
  for (const [name, expected] of Object.entries(files)) {
    const bytes = readFileSync(join(exact, 'android/hybrid', name))
    assert.equal(
      hash(bytes),
      expected,
      'Review the pinned Exact Android script ' + name
    )
  }
}
