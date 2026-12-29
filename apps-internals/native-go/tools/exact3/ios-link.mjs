import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { env } from '../../../../vx/tools/native/exact3.mjs'
import { serveIos } from './android-link.mjs'
import { exact } from './android-probe.mjs'
import { iosTarget } from './ios-probe.mjs'
import { compileMobile, overlayTools } from './mobile.mjs'
import { pilotSources } from './source.mjs'

const dir = mkdtempSync(join(tmpdir(), 'vx-ios-link-'))
try {
  overlayTools(dir)
  await serveIos(env, (edit, index) => {
    const files = pilotSources('ios')[edit]
    const { plan, ibc, sites } = compileMobile(
      dir,
      'step-' + index,
      'ios',
      files
    )
    return {
      version: 3,
      engine: exact,
      target: iosTarget,
      project: edit === 'notes' ? 'notes' : 'todos',
      plan: readFileSync(plan, 'base64'),
      ibc: readFileSync(ibc, 'base64'),
      sites: readFileSync(sites, 'base64')
    }
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
