import assert from 'node:assert/strict'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'

import {
  migrate,
  readDatabase,
  validate
} from '../../../../apps/todos-native/exact3/connected/migrate.mjs'
import { dataFolder, storeFile, verifyStores } from './account-stores.mjs'
import { connect } from './session.mjs'

const workspace = 'design-team'
const account = 'alba'
const key = JSON.stringify([account, workspace])
const title = 'Keep this queued change'
const create = path => mkdirSync(path, { recursive: true, mode: 0o700 })
const read = file => {
  const { version, entries } = readDatabase(file)
  assert.equal(version, 2)
  assert.equal(entries.length, 1)
  return validate(entries[0])
}

const signIn = async (probe, fixture, space = workspace) => {
  const call = async (op, args) => {
    const value = await probe.call(op, args)
    fixture.checkPublic(JSON.stringify(value))
    return value
  }
  assert.equal(await call('profile'), 'null')
  const epoch = await call('enter', { workspace: space })
  await assert.rejects(call('lookup', { epoch, key }), /Provider lookup/)
  const feed = await call('exchange', {
    epoch,
    path: '/api/v1/workspaces/' + space + '/changes?after=0',
    body: ''
  })
  assert.equal(JSON.parse(feed).status, 200)
  return { call, epoch }
}

const createPending = async (start, fixture, todos, root) => {
  const file = storeFile(root, fixture, account, workspace)
  const probes = [connect(start(fixture, root)), connect(start(fixture, root))]
  try {
    const sessions = await Promise.all(
      probes.map(probe => signIn(probe, fixture))
    )
    assert(!existsSync(dataFolder(root)))
    const first = await Promise.all(
      sessions.map(({ call, epoch }) => call('lookup', { epoch, key }))
    )
    assert.deepEqual(first, ['', ''])
    verifyStores(root, fixture, [[account, workspace]])
    const [owner, other] = sessions
    todos.bind(owner.call)
    assert.equal((await todos.addTask(owner.epoch, title)).saved, true)
    const current = await other.call('lookup', { epoch: other.epoch, key })
    assert.equal(JSON.parse(current).queue[0].title, title)
    const stale = await other.call('commit', {
      epoch: other.epoch,
      key,
      previous: '',
      next: current
    })
    assert.equal(stale, false)
    assert.equal(await owner.call('leave', { epoch: owner.epoch }), true)
    assert.equal(await other.call('leave', { epoch: other.epoch }), true)
    console.log(
      'PASS two fresh provider processes share one private store, reject a stale insert and retain the pending edit'
    )
  } finally {
    await Promise.all(probes.map(probe => probe.stop()))
  }
  const pending = read(file)
  assert.equal(pending.queue.length, 1)
  assert.equal(pending.cursor, 0)
  return pending
}

const replay = async (start, fixture, todos, root, pending) => {
  const file = storeFile(root, fixture, account, workspace)
  const probe = connect(start(fixture, root))
  try {
    const { call, epoch } = await signIn(probe, fixture)
    todos.bind(call)
    const before = await todos.localTasks()
    assert.equal(before.queued, 1)
    assert.equal(before.items[0].title, title)
    assert.deepEqual(read(file), pending)
    for (let retry = 0; retry < 2; retry++)
      assert.equal((await todos.syncTasks(epoch)).saved, true)
    const after = await todos.localTasks()
    assert.equal(after.queued, 0)
    assert.equal(after.cursor, 1)
    assert.equal(after.items.length, 1)
    assert.equal(after.items[0].title, title)
    assert.equal(after.items[0].id, pending.queue[0].resource_id)
    assert.equal(await call('leave', { epoch }), true)
    verifyStores(root, fixture, [[account, workspace]])
    return read(file)
  } finally {
    await probe.stop()
  }
}

const invalidCopies = async (start, fixture, root, legacy, valid) => {
  const file = storeFile(root, fixture, account, workspace)
  const folder = dirname(file)
  const saved = readFileSync(valid)
  const probe = connect(start(fixture, root))
  try {
    const { call, epoch } = await signIn(probe, fixture)
    const rejected = async () => {
      await assert.rejects(call('lookup', { epoch, key }), /Provider lookup/)
      await assert.rejects(
        call('commit', {
          epoch,
          key,
          previous: '',
          next: readDatabase(valid).entries[0].body
        }),
        /Provider commit/
      )
      assert(saved.equals(readFileSync(valid)))
    }
    create(dataFolder(root))
    symlinkSync(dirname(valid), folder, 'dir')
    await rejected()
    unlinkSync(folder)
    create(folder)
    await rejected()
    assert(!existsSync(file))
    symlinkSync(valid, file)
    await rejected()
    unlinkSync(file)
    linkSync(valid, file)
    await rejected()
    unlinkSync(file)
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.alloc(1024, 0x3f),
      readFileSync(legacy)
    ]) {
      writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })
      await rejected()
      assert(bytes.equals(readFileSync(file)))
      unlinkSync(file)
    }
    copyFileSync(valid, file)
    chmodSync(file, 0o644)
    await rejected()
    chmodSync(file, 0o600)
    for (const suffix of ['-journal', '-wal', '-shm']) {
      symlinkSync(valid, file + suffix)
      await rejected()
      unlinkSync(file + suffix)
    }
    assert(saved.equals(readFileSync(file)))
    assert.equal(
      await call('lookup', { epoch, key }),
      readDatabase(valid).entries[0].body
    )
    assert.equal(await call('leave', { epoch }), true)
    fixture.next.subject = 'subject-01'
    const other = await signIn(probe, fixture, 'north')
    const otherFile = storeFile(root, fixture, 'alice')
    create(dirname(otherFile))
    renameSync(file, otherFile)
    await assert.rejects(
      other.call('lookup', {
        epoch: other.epoch,
        key: JSON.stringify(['alice', 'north'])
      }),
      /Provider lookup/
    )
    assert(saved.equals(readFileSync(otherFile)))
    await other.call('leave', { epoch: other.epoch })
    console.log(
      'PASS missing, malformed, legacy, exposed, linked and misplaced workspace stores refused with the original bytes intact'
    )
  } finally {
    await probe.stop()
  }
}

export const exerciseRecovery = async (dir, start, todos, fixture) => {
  const fresh = () => mkdtempSync(join(dir, 'install-'))
  const root = fresh(),
    restored = fresh()
  fixture.next.mode = 'ok'
  fixture.next.subject = 'subject-03'
  const file = storeFile(root, fixture, account, workspace)
  const pending = await createPending(start, fixture, todos, root)
  const old = join(dir, 'downgraded.sqlite')
  const copy = storeFile(restored, fixture, account, workspace)
  create(dirname(copy))
  const source = readFileSync(file)
  assert.equal(migrate(file, old, 'rollback').version, 1)
  assert.deepEqual(validate(readDatabase(old).entries[0]), pending)
  assert.equal(migrate(old, copy, 'upgrade').version, 2)
  assert(source.equals(readFileSync(file)))
  const recovered = await replay(start, fixture, todos, restored, pending)
  assert(source.equals(readFileSync(file)))
  const repeated = await replay(start, fixture, todos, root, pending)
  assert.deepEqual(repeated, recovered)
  console.log(
    'PASS schema 2 to 1 to 2 recovery, original and restored clients replay the same queued operation at one server cursor'
  )
  await invalidCopies(start, fixture, fresh(), old, file)
  fixture.verify()
}
