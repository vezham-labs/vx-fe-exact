import assert from 'node:assert/strict'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { playgroundSources } from '../../../../packages/vx/native/exact3/playground/inputs.mjs'
import { compatibilityId } from '../../../../vx/tools/native-kit/exact3-runtime.mjs'

// vx-bot/NOTE: Only the explicit lab tests use this source set. It cannot register or ship a product.
export const playground = host => {
  assert(['ios', 'android', 'macos'].includes(host))
  const root = resolve(
    import.meta.dirname,
    '../../../../packages/vx/native/exact3'
  )
  const read = name => {
    const file = join(root, name)
    const info = lstatSync(file)
    assert(
      info.isFile() && info.size <= 1024 * 1024 && realpathSync(file) === file
    )
    return readFileSync(file, 'utf8')
  }
  const config = JSON.parse(read('playground/app.json'))
  assert.equal(config.app.id, 'app.vezham.native.playground')
  const settings = config.host[host]
  if (host === 'android') settings.applicationId = compatibilityId
  return {
    'app.json': JSON.stringify({
      name: config.name,
      app: { id: compatibilityId, name: config.name },
      host: { [host]: settings }
    }),
    ...playgroundSources(read('playground/app.contract')),
    'index.contract': read('index.contract'),
    'controls.contract': read('controls.contract'),
    'patterns.contract': read('patterns.contract')
  }
}
