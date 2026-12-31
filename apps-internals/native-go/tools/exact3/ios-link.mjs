import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { env } from '../../../../vx/tools/native-kit/exact3.mjs'
import { exact } from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import { iosTarget } from '../../../../vx/tools/native-kit/testing/ios-probe.mjs'
import { mobileStep, serveIos } from './android-link.mjs'
import { compileMobile, overlayTools } from './mobile.mjs'

const dir = mkdtempSync(join(tmpdir(), 'vx-ios-link-'))
try {
  overlayTools(dir)
  await serveIos(env, (edit, index) => {
    const { project, files } = mobileStep('ios', edit)
    const { plan, ibc, sites } = compileMobile(
      dir,
      'step-' + index,
      'ios',
      files
    )
    const admission = JSON.parse(readFileSync(plan + '.admission.json', 'utf8'))
    assert.equal(admission.role, 'app')
    assert.deepEqual(admission.packages, [])
    return {
      version: 3,
      engine: exact,
      target: iosTarget,
      project,
      plan: readFileSync(plan, 'base64'),
      ibc: readFileSync(ibc, 'base64'),
      sites: readFileSync(sites, 'base64')
    }
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
