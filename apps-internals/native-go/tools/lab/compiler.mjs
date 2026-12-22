import assert from 'node:assert/strict'
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { checkout } from '../previews.mjs'
import { toolEnvironment } from '../worker.mjs'

// vx-bot/NOTE: Both lab and Mac checks can use a cached compiler without starting Cargo.
export const cachedCompiler = () => {
  const exact = checkout(toolEnvironment())
  const cachedBaker = () => {
    const dir = join(exact, 'target/host-dev/build/exact-js-bake-tool')
    const versions = readdirSync(dir).filter(n => /^[0-9a-f]+$/.test(n))
    assert.equal(
      versions.length,
      1,
      'Select one cached tool using VX_LAB_BAKER'
    )
    return join(dir, versions[0], 'out/build_script_build')
  }
  const baker = realpathSync(process.env.VX_LAB_BAKER || cachedBaker())
  assert(
    baker.startsWith(join(exact, 'target') + '/') && lstatSync(baker).isFile()
  )
  return {
    baker,
    env: {
      ...toolEnvironment(),
      EXACT: exact,
      EXACT_FEEDBACK: '0',
      EXACT_UPDATE_TRUST: 'development'
    }
  }
}
