import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'

import { checkWorkflow, compatibility } from './exact3/doctor.mjs'

test('Exact 3 engine, protocol, standalone tools and CI agree', () => {
  const { revision, checkouts } = compatibility()
  assert(checkouts >= 7)
  const file = resolve(
    import.meta.dirname,
    '../../../.github/workflows/exact3-native-go-ios.yml'
  )
  const workflow = readFileSync(file, 'utf8')
  assert.equal(checkWorkflow(workflow), 1)
  for (const [from, to] of [
    [revision, '0'.repeat(40)],
    ['contents: read', 'contents: write'],
    ['persist-credentials: false', 'persist-credentials: true'],
    ['actions/checkout@', 'actions/checkout@main #']
  ])
    assert.throws(() => checkWorkflow(workflow.replace(from, to)))
})
