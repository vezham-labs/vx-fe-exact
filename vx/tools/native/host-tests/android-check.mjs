import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { stageAndroidAccount } from '../../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { checkControls } from '../exact3-stage.mjs'
import { invoke, prepareAndroidTools } from '../exact3.mjs'
import { exerciseAccount } from './account-flow.mjs'
import { withIssuer } from './account-issuer.mjs'
import { exerciseRecovery } from './account-recovery.mjs'
import { buildJvm } from './kotlin.mjs'
import { stage } from './session.mjs'

const client = 'todos-android'
const settings = {
  issuer: 'https://login.example.invalid',
  origin: 'https://api.example.invalid',
  client
}
const prepare = root => stageAndroidAccount(root, settings)
const here = import.meta.dirname

const exerciseKeys = async (call, fixture, todos) => {
  const { next, checks } = fixture
  next.subject = 'subject-01'
  next.mode = 'ok'
  const workspace = { workspace: 'north' }
  const key = JSON.stringify(['alice', 'north'])
  const fault = value => call('storage', { fault: value })
  const reject = async () => {
    const count = checks.revoked
    await assert.rejects(call('enter', workspace), /Provider enter/)
    assert.equal(checks.revoked, count + 1)
    assert.equal(fixture.latest().active, false)
    assert.equal(await call('profile'), 'null')
  }
  const initial = checks.inspected
  for (const mode of ['expired', 'excessive', 'refresh', 'wrong-type']) {
    next.mode = mode
    await reject()
  }
  assert.equal(checks.inspected, initial)
  next.mode = 'ok'
  for (const failure of ['locked', 'readback']) {
    await fault(failure)
    await reject()
    assert.equal((await fault('ok')).items, 0)
  }
  console.log(
    'PASS invalid token type, refresh credential, disallowed lifetime and failed key readback revoke the grant'
  )
  for (const failure of ['locked', 'missing', 'changed']) {
    const epoch = await call('enter', workspace)
    assert.equal((await todos.confirmProfile(epoch)).saved, true)
    await assert.rejects(call('enter', workspace), /Provider enter/)
    assert.equal((await fault(failure)).items, 1)
    await assert.rejects(call('lookup', { epoch, key }), /Provider lookup/)
    assert.equal((await fault('ok')).items, 0)
    assert.equal(await call('profile'), 'null')
    assert.equal(await call('leave', { epoch }), false)
  }
  console.log(
    'PASS failed wrapping revokes the grant, and locked, missing or replaced keys invalidate the session'
  )
}

const check = dir => {
  const root = join(dir, 'check')
  const provider = prepare(root)
  assert.throws(() => prepare(root), { code: 'EEXIST' })
  const read = name => readFileSync(join(root, name), 'utf8')
  const manifest = JSON.parse(read('app.json'))
  assert.deepEqual(Object.keys(manifest.host), ['android'])
  assert.equal(manifest.app.id, 'app.vezham.todos.exact3.connected')
  assert.match(
    read('modules/todo-store/module.contract'),
    /present enter\(workspace: string\) -> string/
  )
  assert.doesNotMatch(read('app.contract'), /alice-north|bob-north|symbol:sf\//)
  assert.doesNotMatch(
    read('app.ts'),
    /chooseProfile|\benter\b|access_token|AndroidKeyStore/
  )
  assert.deepEqual(
    readdirSync(provider)
      .filter(name => name.endsWith('.kt'))
      .sort(),
    [
      'Authorization.kt',
      'Database.kt',
      'Deployment.kt',
      'Host.kt',
      'PilotStore.kt',
      'TodoStore.kt'
    ]
  )
  for (const file of readdirSync(provider).filter(name =>
    name.endsWith('.kt')
  )) {
    const contents = readFileSync(join(provider, file), 'utf8')
    assert.doesNotMatch(
      contents,
      /127\.0\.0\.1|localhost|__vx|VX_TODO_|Fixture|48786|client_secret|introspection_secret/
    )
  }
  const result = invoke(root, 'check', 'check', 'android').result
  assert.equal(result.ok, true)
  assert.equal(result.errors, 0)
  assert.deepEqual(result.holes, [])
  const source = resolve(
    here,
    '../../../../apps/todos-native/exact3/connected/native-account'
  )
  checkControls(source, root, 'android', invoke)
  const actual = join(dir, 'todos/modules/todo-store/android')
  for (const file of readdirSync(provider)) {
    assert.deepEqual(
      readFileSync(join(provider, file)),
      readFileSync(join(actual, file))
    )
  }
  console.log('PASS standalone Android Contract and staged provider contents')
}

assert(
  process.env.TODO_API_BIN,
  'Set TODO_API_BIN to the Go API with native OAuth support'
)
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vx-android-account-')))
try {
  prepareAndroidTools(dir)
  const todos = await stage(dir, 'todos', 'android', prepare)
  const folder = join(dir, 'todos/modules/todo-store/android')
  const files = readdirSync(folder)
    .filter(name => name.endsWith('.kt'))
    .map(name => join(folder, name))
  const start = buildJvm(dir, 'exact.local.todo_store.AndroidFixtureKt', [
    ...files,
    join(here, 'AndroidFixture.kt')
  ])
  await withIssuer(
    dir,
    async fixture => {
      const launch = ({ issuer, origin }, base = dir) =>
        start(issuer, origin, base)
      await exerciseAccount(dir, launch, todos, fixture, exerciseKeys)
      await exerciseRecovery(dir, launch, todos, fixture)
      console.log(
        'PASS Android recovery issuer checks',
        JSON.stringify(fixture.checks)
      )
    },
    client
  )
  check(dir)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
