import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { bakeMacPlan, macSession } from './connected-mac.mjs'

const input = key => {
  const path = process.env[key]
  assert(path && isAbsolute(path), 'Set ' + key + ' to a trusted absolute path')
  return realpathSync(path)
}
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const digest = path =>
  createHash('sha256').update(readFileSync(path)).digest('hex')

export const prepareWorkspaceMac = folder => {
  const app = input('TODO_RESTORE_MAC')
  const baker = input('TODO_MAC_BAKER')
  execFileSync('codesign', ['--verify', '--strict', '--deep', app])
  const receipt = json(join(app, 'Contents/Resources/receipt.json'))
  const id = 'app.vezham.todos.lab'
  assert.equal(receipt.app.id, id)
  assert.equal(receipt.platform, 'macos')
  assert.equal(receipt.target, 'aarch64-apple-darwin')
  assert.equal(receipt.build.trust, 'development')
  const api = receipt.build.backendOrigin
  assert.match(api, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/)
  const port = Number(new URL(api).port)
  assert(port >= 1024 && port <= 65535)
  const grants = 'sqlite.open app:/data/connected.db\nnet.fetch ' + api
  assert.equal(receipt.build.compat.inputs.grantCeiling, grants)
  const out = bakeMacPlan({ api, folder, baker, workspaces: true })
  const meta = json(join(out, 'app.module.json'))
  assert.equal(meta.appId, id)
  assert.equal(meta.grants, grants)
  assert.equal(meta.backendOrigin, api)
  const plan = join(out, 'app.plan')
  assert.equal(digest(plan), meta.plan.sha256)
  assert.equal(digest(join(out, 'app.hbc')), meta.module.sha256)
  console.log('Mac workspace payload', meta.plan.sha256, meta.module.sha256)
  const name = 'pilot'
  let sequence = 0
  const start = (first, seed = ++sequence) =>
    macSession({ app, folder, name, plan, first, seed })
  const readStorage = () => {
    const file = join(
      realpathSync(folder),
      'Library/Caches/exact',
      id,
      'agent',
      name,
      'data/connected.db'
    )
    assert.equal(realpathSync(file), file)
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      const rows = db.prepare('SELECT id,body FROM snapshots ORDER BY id').all()
      assert.equal(rows.length, 3)
      assert.equal(
        db.prepare('PRAGMA integrity_check').get().integrity_check,
        'ok'
      )
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1)
      for (const row of rows) {
        const state = JSON.parse(row.body)
        const { accountId, workspaceId } = state.scope
        assert.equal(row.id, JSON.stringify([accountId, workspaceId]))
        assert(!/ticket|Bearer |[a-f0-9]{64}/.test(row.body))
      }
      return rows
    } finally {
      db.close()
    }
  }
  const checkStorage = () => {
    for (const row of readStorage())
      assert.deepEqual(JSON.parse(row.body).queue, [])
  }
  // vx-bot/NOTE: Omit EXACT_PLAN to run the original embedded demo against the same disposable store.
  const checkFallback = async operation => {
    const before = readStorage()
    const north = before.find(
      row => row.id === JSON.stringify(['alice', 'north'])
    )
    assert(north, 'The original North snapshot is missing')
    const { queue } = JSON.parse(north.body)
    assert.equal(queue.length, 1)
    assert(operation)
    assert.equal(queue[0].operation_id, operation)
    const legacy = await macSession({
      app,
      folder,
      name,
      first: false,
      seed: ++sequence
    })
    try {
      const state = await legacy.read()
      assert(!state.identity && !state.choose)
      assert.equal(state.cursor, 0)
      assert.equal(state.pending, 0)
      assert.deepEqual(state.items, [])
      assert(
        (await legacy.tree()).some(node => node.props.testId === 'new-todo')
      )
    } finally {
      await legacy.close()
    }
    assert.deepEqual(readStorage(), before)
    console.log(
      'PASS the original Mac demo displayed no workspace data and preserved all three SQLite rows byte for byte'
    )
  }
  return { port, start, checkStorage, checkFallback }
}
