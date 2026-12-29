import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { buildJvm } from './kotlin.mjs'
import { runSuite } from './session.mjs'

await runSuite('android', dir => {
  const source = (product, pkg, name) =>
    join(dir, product, 'modules', pkg, 'android', name + '.kt')
  const common = source('todos', 'todo-store', 'PilotStore')
  assert.deepEqual(
    readFileSync(common),
    readFileSync(source('notes', 'notebook', 'PilotStore'))
  )
  return buildJvm(dir, 'app.vezham.pilot.ProviderTestKt', [
    common,
    source('todos', 'todo-store', 'TodoStore'),
    source('notes', 'notebook', 'Notebook'),
    join(import.meta.dirname, 'ProviderTest.kt')
  ])
})
console.log(
  'PASS Kotlin denied mismatched identity, expired lease and late response after sign-out'
)
