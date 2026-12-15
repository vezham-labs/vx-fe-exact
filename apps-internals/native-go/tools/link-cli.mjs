import assert from 'node:assert/strict'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const repo = process.env.VX_NATIVE_CLI || resolve(root, '../vx-fe-cli')
const src = realpathSync(join(repo, 'packages/cli/native'))
const pkg = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'))
assert.equal(pkg.name, '@vx-cli/native')
const collection = JSON.parse(
  readFileSync(join(src, 'generators.json'), 'utf8')
)
for (const key of ['application', 'register']) {
  const { factory, schema } = collection.generators[key]
  for (const file of [factory, schema])
    assert(lstatSync(join(src, file)).isFile())
}
const scope = join(root, 'node_modules/@vx-cli')
mkdirSync(scope, { recursive: true })
assert.equal(realpathSync(scope), scope)
const dest = join(scope, 'native')
if (lstatSync(dest, { throwIfNoEntry: false })) {
  assert.equal(
    realpathSync(dest),
    src,
    'A different @vx-cli/native installation already exists'
  )
} else {
  symlinkSync(src, dest, 'junction')
}
console.log('Linked @vx-cli/native', pkg.version, 'from', src)
