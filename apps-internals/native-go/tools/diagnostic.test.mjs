import assert from 'node:assert/strict'
import { test } from 'node:test'

import { diagnostic } from './exact3/diagnostic.mjs'

test('only known preview stages appear in support messages', () => {
  const secret = 'private draft /Users/someone ticket=123456'
  const fallback = diagnostic(null)
  for (const data of [
    secret,
    'constructor',
    '__proto__',
    new Error(secret),
    { message: secret },
    {
      toString() {
        throw Error('unexpected coercion')
      }
    }
  ]) {
    assert.equal(diagnostic(data), fallback)
  }
  for (const stage of ['source', 'compile', 'reload', 'handoff']) {
    const result = diagnostic(stage)
    assert(result.startsWith('[native-go/' + stage + '] '))
    assert(result.length < 120)
    assert(!result.includes(secret))
  }
})
