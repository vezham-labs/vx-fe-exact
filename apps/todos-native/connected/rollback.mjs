import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { verifyConnected } from '../../../vx/tools/native/connected-check.mjs'
import {
  bakeMacPlan,
  macSession
} from '../../../vx/tools/native/connected-mac.mjs'

const input = key => {
  const path = process.env[key]
  assert(path && isAbsolute(path), 'Set ' + key + ' to a trusted absolute path')
  return realpathSync(path)
}
const digest = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const binary = input('TODO_API_BIN')
const baker = input('TODO_MAC_BAKER')
const app = input('TODO_RESTORE_MAC')
execFileSync('codesign', ['--verify', '--deep', '--strict', app])
const restore = json(join(app, 'Contents/Resources/receipt.json'))
const id = 'app.vezham.todos.lab'
assert.equal(restore.app.id, id)
assert.equal(restore.platform, 'macos')
assert.equal(restore.target, 'aarch64-apple-darwin')
assert.equal(restore.build.trust, 'development')
const origin = restore.build.backendOrigin
assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/)
const port = Number(new URL(origin).port)
assert(port >= 1024 && port <= 65535)
const grants = 'sqlite.open app:/data/connected.db\nnet.fetch ' + origin
assert.equal(restore.build.compat.inputs.grantCeiling, grants)
const executable = join(app, 'Contents/MacOS/Connected Todos')
const checksum = digest(executable)
console.log('Restore executable', checksum)
console.log('Go reference', digest(binary))
console.log('Exact compiler', digest(baker))

// vx-bot/NOTE: Only inspect the isolated agent database while its native process is closed.
const database = ({ folder, name }, work, write = false) => {
  const path = join(
    realpathSync(folder),
    'Library/Caches/exact',
    id,
    'agent',
    name,
    'data/connected.db'
  )
  assert.equal(realpathSync(path), path)
  const db = new DatabaseSync(path, { readOnly: !write })
  try {
    return work(db)
  } finally {
    db.close()
  }
}
const read = (opts, version) =>
  database(opts, db => {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, version)
    assert.equal(
      db.prepare('PRAGMA integrity_check').get().integrity_check,
      'ok'
    )
    const columns = db
      .prepare('PRAGMA table_xinfo(snapshots)')
      .all()
      .map(row => row.name)
    assert.deepEqual(
      columns,
      version === 1 ? ['id', 'body', 'scope_key'] : ['id', 'body']
    )
    return db.prepare('SELECT id, body FROM snapshots ORDER BY id').all()
  })
const use = async (opts, run) => {
  const client = await macSession(opts)
  try {
    return await run(client)
  } finally {
    await client.close()
  }
}
const open = opts => use(opts, client => client.read())
const seed = opts =>
  use({ ...opts, first: true }, async client => {
    await client.act('new-todo', { op: 'type', text: 'Retain me' })
    assert.equal((await client.act('add')).pending, 1)
  })
const proveMigration = async (opts, plan) => {
  const clean = { ...opts, name: opts.name + '-clean', plan }
  await seed(clean)
  assert.equal(read(clean, 1).length, 1)
  database(
    clean,
    db => {
      assert.throws(
        () => db.exec("UPDATE snapshots SET id='wrong workspace'"),
        /CHECK constraint failed/
      )
    },
    true
  )
  assert.equal((await open({ ...clean, first: false })).pending, 1)
  console.log(
    'PASS new database rejected a cross-workspace key change and retained its queued write'
  )

  const test = { ...opts, first: false, name: opts.name + '-upgrade' }
  await seed(test)
  const rows = read(test, 0)
  assert.equal(rows.length, 1)
  const migrated = await open({ ...test, plan })
  assert.equal(migrated.pending, 1, migrated.message)
  assert.deepEqual(read(test, 1), rows)
  assert.equal((await open(test)).pending, 1)
  assert.deepEqual(read(test, 1), rows)
  console.log(
    'PASS previous queued write survived native upgrade and restore byte for byte'
  )

  // vx-bot/NOTE: Damage only a scratch copy, after the original client has exited.
  const bad = { ...test, name: opts.name + '-invalid' }
  await seed(bad)
  database(
    bad,
    db => db.exec("UPDATE snapshots SET id='wrong workspace'"),
    true
  )
  const mismatched = read(bad, 0)
  assert.equal(
    (await open({ ...bad, plan })).message,
    'Local storage unavailable.'
  )
  assert.deepEqual(read(bad, 0), mismatched)
  console.log(
    'PASS incompatible scope rolled back the schema and preserved the pending row'
  )
  const future = { ...test, name: opts.name + '-future' }
  await seed(future)
  const original = read(future, 0)
  database(future, db => db.exec('PRAGMA user_version=2'), true)
  assert.equal(
    (await open({ ...future, plan })).message,
    'Local storage unavailable.'
  )
  assert.deepEqual(read(future, 2), original)
  console.log('PASS unsupported future schema was left untouched')
}

const uploads = []
let pending,
  plan,
  restored = false
await verifyConnected({
  binary,
  product: 'todos',
  port,
  onMutation: operation => uploads.push(operation),
  prepare: ({ api, folder }) => {
    assert.equal(api, origin)
    const compile = () =>
      bakeMacPlan({ api, folder: mkdtempSync(join(folder, 'build-')), baker })
    const output = compile()
    const repeat = compile()
    for (const file of ['app.plan', 'app.hbc', 'app.js', 'app.module.json']) {
      const expected = digest(join(output, file))
      assert.equal(
        digest(join(repeat, file)),
        expected,
        'Different native payloads for ' + file
      )
      console.log(file, expected)
    }
    console.log(
      'PASS two clean output directories produced identical application payloads'
    )
    const candidate = json(join(output, 'app.module.json'))
    assert.equal(candidate.appId, id)
    assert.equal(candidate.backendOrigin, origin)
    assert.equal(candidate.grants, grants)
    plan = join(output, 'app.plan')
    assert.equal(digest(plan), candidate.plan.sha256)
    assert.equal(digest(join(output, 'app.hbc')), candidate.module.sha256)
    assert.equal(digest(join(output, 'app.js')), candidate.web.sha256)
    return app
  },
  launch: async opts => {
    if (opts.first) {
      await proveMigration(opts, plan)
      assert.equal((await open(opts)).pending, 0)
      assert.deepEqual(read(opts, 0), [])
      return macSession({ ...opts, first: false, plan })
    }
    const rows = read(opts, 1)
    assert.equal(rows.length, 1)
    const state = JSON.parse(rows[0].body)
    if (!pending) {
      assert.equal(state.queue.length, 1)
      assert.equal(state.cursor, 0)
      pending = state.queue[0]
      assert(pending.operation_id)
      assert.deepEqual(uploads, [])
    } else if (uploads.length === 1) {
      assert.deepEqual(state.queue, [pending])
      assert.equal(uploads[0], pending.operation_id)
    } else {
      assert.deepEqual(state.queue, [])
      assert.equal(state.cursor, 5)
      assert.deepEqual(uploads.slice(0, 2), [
        pending.operation_id,
        pending.operation_id
      ])
      assert.equal(uploads.filter(op => op === pending.operation_id).length, 2)
      restored = true
    }
    return macSession(opts)
  }
})
assert(restored)
assert.equal(digest(executable), checksum)
console.log(
  'PASS original client recovered the candidate edit, retried the same ID and kept SQLite v1'
)
