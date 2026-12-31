import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { stageAndroidRelease } from '../../release/android-account.mjs'
import { androidRehearsal } from '../../release/exact3-android-evidence.mjs'
import { buildJvm } from './kotlin.mjs'
import { stage } from './session.mjs'

export const client = androidRehearsal.client
export const prepare = root => stageAndroidRelease('todos', root)
const here = import.meta.dirname

export const buildAndroidAccount = async dir => {
  const todos = await stage(dir, 'todos', 'android', prepare)
  const folder = join(dir, 'todos/modules/todo-store/android')
  const files = readdirSync(folder)
    .filter(name => name.endsWith('.kt'))
    .map(name => join(folder, name))
  const start = buildJvm(dir, 'exact.local.todo_store.AndroidFixtureKt', [
    ...files,
    join(here, 'AndroidFixture.kt')
  ])
  return {
    todos,
    start: ({ issuer, origin }, base = dir) => start(issuer, origin, base)
  }
}
