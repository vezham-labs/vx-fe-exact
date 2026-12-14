import assert from 'node:assert/strict'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { hash, products } from '../previews.mjs'

const rules = '../../packages/vx/products/todos/src/index.ts'
const view = 'app.contract'

export const fixture = () => {
  const temp = mkdtempSync(join(realpathSync(tmpdir()), 'vx-sim-'))
  const source = join(temp, 'apps/todos-native')
  const close = () => rmSync(temp, { recursive: true, force: true })
  try {
    mkdirSync(source, { recursive: true })
    mkdirSync(join(temp, 'packages/vx/products/todos/src'), { recursive: true })
    for (const file of ['app.json', 'tsconfig.json', view, 'app.ts', rules])
      copyFileSync(join(products.todos, file), join(source, file))
    const originals = [view, rules].map(f =>
      readFileSync(join(source, f), 'utf8')
    )
    let phase = 0
    const versions = []
    const record = () => {
      versions.push({
        contract: hash(readFileSync(join(source, view))),
        shared: hash(readFileSync(join(source, rules)))
      })
    }
    record()
    return {
      source,
      close,
      versions,
      advance(n) {
        assert.equal(n, phase + 1)
        const changes = [
          [0, '} left', '} pending'],
          [1, 'items.reduce', '7 + items.reduce']
        ]
        if (n === 3) {
          writeFileSync(join(source, view), originals[0])
          writeFileSync(join(source, rules), originals[1])
        } else {
          assert(n === 1 || n === 2)
          const [i, before, after] = changes[n - 1]
          assert.equal(originals[i].split(before).length, 2)
          writeFileSync(
            join(source, [view, rules][i]),
            originals[i].replace(before, after)
          )
        }
        phase = n
        record()
      }
    }
  } catch (e) {
    close()
    throw e
  }
}
