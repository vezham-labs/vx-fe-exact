import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

import { runPreview } from './preview-cli.mjs'
import { hash, home, json, products } from './previews.mjs'
import { clientFor, resolveCompiler, startWorker } from './worker.mjs'

const output = join(home, 'dist/macos')
rmSync(join(output, 'live-passed.json'), { force: true })
const app = join(output, 'NativeGo.app')
const exe = join(app, 'Contents/MacOS/NativeGo')
const digest = hash(readFileSync(exe))
execFileSync('codesign', ['--verify', '--strict', '--deep', app])
const client = clientFor(join(app, 'Contents/Resources/PreviewClient.json'))
const compiler = resolveCompiler()
const temp = mkdtempSync(join(realpathSync(tmpdir()), 'vx-go-test-'))
const source = join(temp, 'apps/todos-native')
const rules = '../../packages/vx/products/todos/src/index.ts'
const code = join(temp, 'code')
const sessions = []
const invites = {}
const log = []
let child
let offline = false,
  hold = false,
  release
const listener = (options, handle) =>
  createServer(options, (req, res) => {
    if (req.url === '/poll') {
      if (offline) {
        res.destroy()
        return
      }
      if (hold) {
        release = () => handle(req, res)
        return
      }
    }
    handle(req, res)
  })

try {
  mkdirSync(source, { recursive: true })
  mkdirSync(join(temp, 'packages/vx/products/todos/src'), { recursive: true })
  for (const name of [
    'app.json',
    'app.contract',
    'app.ts',
    'tsconfig.json',
    rules
  ])
    copyFileSync(join(products.todos, name), join(source, name))
  const change = (name, from, to) => {
    const text = readFileSync(join(products.todos, name), 'utf8')
    assert(text.includes(from))
    writeFileSync(
      join(source, name),
      text.replace(from, () => to)
    )
  }
  for (const project of ['todos', 'inventory']) {
    const worker = await startWorker({
      project,
      client,
      compiler,
      createListener: project === 'todos' ? listener : undefined,
      source: project === 'todos' ? source : products.inventory,
      onInvite: ticket => {
        invites[project] = ticket.code
      },
      log: (event, ...args) => {
        console.log(project, event, ...args)
      },
      interval: 200
    })
    sessions.push(worker)
    await worker.update()
  }
  child = spawn(exe, [], {
    env: {
      ...process.env,
      EXACT_AGENT: '1',
      VX_GO_TEST: '1',
      VX_GO_TEST_PAIR: code
    },
    stdio: ['pipe', 'pipe', 'inherit', 'pipe']
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const next = async () => {
    let timer
    try {
      const { done, value } = await Promise.race([
        lines.next(),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Native Go did not answer')),
            15000
          )
        })
      ])
      assert(!done, 'Native Go closed')
      const result = JSON.parse(value)
      assert(!result.error, result.error)
      return result
    } finally {
      clearTimeout(timer)
    }
  }
  const ask = async op => {
    child.stdin.write(JSON.stringify(op) + '\n')
    return next()
  }
  const state = async () => {
    await ask({ op: 'clock', data: true })
    return ask({ op: 'state' })
  }
  const wait = async (project, status) => {
    let current
    const until = Date.now() + 25000
    do {
      current = await state()
      if (current.live === status && current.project === project) {
        assert.equal(current.pid, child.pid)
        assert.equal(current.sessions, 1)
        log.push([project, status])
        console.log('Verified', project, status)
        return current
      }
      await delay(120)
    } while (Date.now() < until)
    throw new Error(
      'Expected ' +
        project +
        ' ' +
        status +
        ' but saw ' +
        current.project +
        ' ' +
        current.live
    )
  }
  const pair = async project => {
    writeFileSync(code, invites[project], { mode: 0o600 })
    child.stdio[3].write(Buffer.from([254]))
    assert((await next()).pairing)
    rmSync(code)
  }
  const activeNode = async testId => {
    const { nodes } = await ask({ op: 'tree' })
    const node = nodes.find(n => !n.inactive && n.props.testId === testId)
    assert(node, 'Missing active node ' + testId)
    return node
  }
  const count = async () => (await activeNode('count')).props.text
  const add = async title => {
    const { id } = await activeNode('new-todo')
    await ask({ op: 'type', id, text: title })
    await ask({ op: 'type', id, key: 'Enter' })
    assert.equal((await state()).resources.listData.items[0].title, title)
  }
  assert.equal((await next()).pid, child.pid)
  await pair('todos')
  await wait('todos', 'Live 1')
  assert.equal(await count(), '0 items left')
  await add('Keep through save')
  await ask({ op: 'tap', id: (await activeNode('toggle-1')).id })
  const checked = (await state()).resources.listData
  assert.equal(checked.items[0].done, true)
  const checkRetained = async label => {
    assert.deepEqual((await state()).resources.listData, checked)
    assert.equal(await count(), label)
    assert.equal((await activeNode('title-1')).props.text, 'Keep through save')
  }
  change('app.contract', '} left', '} pending')
  await wait('todos', 'Live 2')
  await checkRetained('0 items pending')
  change('app.contract', 'shape Todo', 'this is not a Contract')
  await wait('todos', 'Compile error')
  await checkRetained('0 items pending')
  change('app.contract', '} left', '} remaining')
  await wait('todos', 'Live 3')
  await checkRetained('0 items remaining')
  await ask({ op: 'tap', id: (await activeNode('remove-1')).id })
  assert.equal((await state()).resources.listData.items.length, 0)
  offline = true
  await wait('todos', 'Reconnecting')
  change(rules, 'items.reduce', '7 + items.reduce')
  await sessions[0].update()
  offline = false
  const changed = await wait('todos', 'Live 4')
  assert.equal(changed.resources.listData.remaining, 7)
  assert.equal(await count(), '7 items remaining')
  await add('Local only')
  hold = true
  for (let n = 0; n < 50 && !release; n++) await delay(50)
  assert(release, 'Expected a pending Todos poll')
  const old = invites.todos
  await pair('inventory')
  const inventory = await wait('inventory', 'Live 1')
  hold = false
  release()
  assert.equal(inventory.resources.stock.units, 3)
  assert(!JSON.stringify(await state()).includes('Local only'))
  assert(!inventory.resources.listData)
  assert.notEqual(invites.todos, old)
  sessions[1].revoke()
  await wait('inventory', 'Bundled')
  await pair('todos')
  assert.equal(
    (await wait('todos', 'Live 4')).resources.listData.items.length,
    0
  )
  const controller = new AbortController()
  const transfers = []
  let ticket,
    failure,
    workerProcess,
    invitationDir,
    reconnects = 0
  change('app.contract', '} left', '} synced')
  const connected = runPreview({
    project: 'todos',
    source,
    interval: 100,
    signal: controller.signal,
    launch: (...args) => {
      workerProcess = spawn(...args)
      return workerProcess
    },
    invite: (value, dir) => {
      invitationDir = dir
      ticket = value.code
    },
    log: (event, ...details) => {
      if (event === 'Sync') transfers.push(details[2])
      if (event === 'Reconnecting worker') {
        reconnects++
        change(rules, 'items.reduce', '11 + items.reduce')
      }
      console.log('Worker', event, ...details)
    }
  }).catch(error => {
    failure = error
  })
  try {
    for (let n = 0; n < 300 && !ticket && !failure; n++) await delay(100)
    if (failure) throw failure
    assert(ticket, 'Worker did not issue an invitation')
    invites.todos = ticket
    await pair('todos')
    const synced = await wait('todos', 'Live 1')
    assert.equal(synced.resources.listData.items.length, 0)
    assert.equal(await count(), '7 items synced')
    change(rules, 'items.reduce', '9 + items.reduce')
    await wait('todos', 'Live 2')
    assert.equal(await count(), '9 items synced')
    change('app.contract', '} left', '} transferred')
    await wait('todos', 'Live 3')
    assert.equal(await count(), '9 items transferred')
    const prior = workerProcess
    const priorTicket = ticket
    const priorDir = invitationDir
    await add('Before disconnect')
    prior.stdin.end()
    await wait('todos', 'Reconnecting')
    for (let n = 0; n < 300 && ticket === priorTicket && !failure; n++)
      await delay(100)
    if (failure) throw failure
    assert.equal(reconnects, 1)
    assert(
      prior.exitCode === 0 && prior.pid !== workerProcess.pid,
      'Expected a replacement preview process'
    )
    assert(!existsSync(priorDir), 'Previous invitation directory still present')
    assert(
      ticket !== priorTicket &&
        ticket.split('.').at(-1) !== priorTicket.split('.').at(-1),
      'Expected new invitation credentials'
    )
    invites.todos = ticket
    await pair('todos')
    const restored = await wait('todos', 'Live 1')
    assert.equal(restored.resources.listData.items.length, 0)
    assert.equal(await count(), '11 items transferred')
    change('app.contract', '} left', '} recovered')
    await wait('todos', 'Live 2')
    assert.equal(await count(), '11 items recovered')
    assert.deepEqual(transfers, [
      'contract, data, rules',
      'rules',
      'contract',
      'contract, data, rules',
      'contract'
    ])
  } finally {
    controller.abort()
    await connected
  }
  if (failure) throw failure
  assert.equal(hash(readFileSync(exe)), digest)
  const report = {
    ...json(join(output, 'build.json')),
    binarySHA256: digest,
    pid: child.pid,
    events: log,
    transfers,
    reconnects,
    passedAt: new Date().toISOString()
  }
  writeFileSync(
    join(output, 'live-passed.json'),
    JSON.stringify(report, null, 2) + '\n'
  )
  console.log('Live preview passed', report.pid)
} finally {
  child?.stdin.end()
  await Promise.all(sessions.map(s => s.close()))
  rmSync(temp, { recursive: true, force: true })
}
