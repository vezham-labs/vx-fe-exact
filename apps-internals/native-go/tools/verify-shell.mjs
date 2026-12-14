import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

import { listen } from './pairing.mjs'
import { home, json } from './previews.mjs'

const dir = mkdtempSync(join(tmpdir(), 'vx-go-shell-'))
const file = join(dir, 'ticket')
const app = join(home, 'dist/macos/NativeGo.app')
execFileSync('codesign', ['--verify', '--strict', app])
const resources = join(app, 'Contents/Resources')
const load = name =>
  readFileSync(join(resources, 'Previews/todos', name)).toString('base64')
const payload = {
  receipt: load('app.module.json'),
  plan: load('app.plan'),
  module: load('app.hbc')
}
let worker, child
try {
  worker = await listen({
    project: 'todos',
    client: json(join(resources, 'PreviewClient.json')),
    onInvite: value => writeFileSync(file, value.code, { mode: 0o600 })
  })
  worker.publish(payload)
  child = spawn(join(app, 'Contents/MacOS/NativeGo'), [], {
    env: {
      ...process.env,
      EXACT_AGENT: '1',
      VX_GO_TEST: '1',
      VX_GO_TEST_PAIR: file
    },
    stdio: ['pipe', 'pipe', 'inherit', 'pipe'],
    timeout: 50000
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const ask = async code => {
    if (code !== undefined) child.stdio[3].write(Buffer.from([code]))
    const { value, done } = await lines.next()
    assert(!done, 'Client closed')
    const r = JSON.parse(value)
    assert(!r.error, r.error)
    return r
  }
  const wait = async status => {
    for (let i = 0; i < 70; i++) {
      const r = await ask(253)
      if (r.status === status) return r
      await delay(150)
    }
    throw Error('Missing status ' + status)
  }
  assert((await ask()).ready)
  assert((await ask(253)).fullWindow)
  await ask(1)
  assert.deepEqual((await ask(253)).recent, ['inventory', 'todos'])
  const homeState = await ask(252)
  assert.equal(homeState.sessions, 0)
  assert(!homeState.fullWindow)
  assert.deepEqual((await ask(249)).recent, [])
  await ask(0)
  assert((await ask(254)).pairing)
  assert((await wait('Live 1')).fullWindow)
  assert((await ask(250)).paused)
  worker.publish(payload)
  await wait('Refresh paused')
  assert(!(await ask(250)).paused)
  await wait('Live 2')
  worker.failed()
  const failure = await wait('Compile error')
  assert(failure.warning && failure.fullWindow)
  worker.publish(payload)
  assert(!(await wait('Live 3')).warning)
  const reload = await ask(251)
  assert(reload.fullWindow && reload.sessions === 1)
  const closed = await ask(252)
  assert.equal(closed.sessions, 0)
  assert.equal(closed.events, 0)
  assert(!closed.warning)
  console.log(
    'Verified full window, Home, recents, live pause/resume, error overlay, recovery, reload and teardown'
  )
} finally {
  if (child && child.exitCode === null && !child.signalCode) {
    const exit = once(child, 'exit')
    child.stdin.end()
    await exit
  }
  await worker?.close()
  rmSync(dir, { force: true, recursive: true })
}
