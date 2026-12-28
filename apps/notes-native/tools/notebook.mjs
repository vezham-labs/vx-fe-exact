import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'

import { control, id, session } from './mac-host.mjs'

export const fresh = root => {
  const home = mkdtempSync(join(root, 'home-'))
  const dir = join(home, 'Library/Caches/exact', id, 'agent/bench/data')
  mkdirSync(dir, { recursive: true })
  return { home, file: join(dir, 'notes.db') }
}
export { database, state } from './store.mjs'

export const run = (store, plan, test) =>
  session(store.home, plan, async ask => {
    const settle = async () =>
      assert.equal((await ask({ op: 'clock', data: true })).settled, true)
    const tree = async () => (await ask({ op: 'tree' })).nodes
    const props = async key => control(await tree(), key).props
    const tap = async key => {
      await ask({ op: 'tap', id: control(await tree(), key).id })
      await settle()
    }
    const type = async (key, text) =>
      ask({ op: 'type', id: control(await tree(), key).id, text })
    assert.equal((await ask()).ready, true)
    await settle()
    await test({ tap, type, props, tree })
    return {}
  })
