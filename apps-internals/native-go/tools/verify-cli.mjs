import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'

import { sign } from './pairing.mjs'
import { checkReceipt, home } from './previews.mjs'

const config = readFileSync(
  join(home, 'dist/macos/NativeGo.app/Contents/Resources/PreviewClient.json')
)
assert(
  !JSON.parse(config).httpsHost,
  'Use a loopback macOS build for this local test'
)
const client = config.toString('base64')
const children = []
const stop = () => {
  for (const { child } of children)
    if (child.exitCode === null && !child.signalCode && child.pid)
      try {
        process.kill(-child.pid, 'SIGINT')
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, stop)
const wait = async (fn, msg, timeout = 120000) => {
  const end = Date.now() + timeout
  while (!fn()) {
    if (Date.now() > end) throw Error(msg)
    await delay(125)
  }
}
const start = target => {
  const child = spawn(
    'pnpm',
    ['nx', 'run', target + ':exact2-dev', '--output-style=stream'],
    {
      cwd: resolve(home, '../..'),
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
        USER: process.env.USER,
        NX_DAEMON: 'false',
        NX_NO_CLOUD: 'true',
        EXACT_FEEDBACK: '0'
      },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )
  const rec = { child, logs: '', done: once(child, 'exit') }
  children.push(rec)
  const read = b => (rec.logs += stripVTControlCharacters(b.toString()))
  child.stdout.on('data', read)
  child.stderr.on('data', read)
  return rec
}
const open = async (target, expected) => {
  const rec = start(target)
  let path
  await wait(() => {
    assert(
      rec.child.exitCode === null && !rec.child.signalCode,
      target + ' ended early'
    )
    path = rec.logs.match(/pbcopy < "([^"]+pair\.txt)"/)?.[1]
    return (
      path &&
      existsSync(path) &&
      rec.logs.includes('Ready ' + expected) &&
      rec.logs.includes('QR invitation')
    )
  }, target + ' failed to issue a QR')
  const dir = dirname(path)
  rec.dir = dir
  const qr = join(dir, 'invite.png')
  assert(
    readFileSync(qr)
      .subarray(0, 8)
      .equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  )
  assert.equal(statSync(path).mode & 0o077, 0)
  const [project, port, id, key] = readFileSync(path, 'utf8').split('.')
  assert.equal(project, expected)
  assert(!rec.logs.includes(key))
  let secret = key,
    n = 0
  const request = async (op, auth = secret) => {
    const nonce = randomBytes(16).toString('hex')
    const response = await fetch('http://127.0.0.1:' + port + '/' + op, {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: {
        'vx-client': client,
        'vx-counter': String(++n),
        'vx-revision': '0',
        'vx-request': nonce,
        'vx-proof': sign(auth, [id, project, op, n, 0, nonce].join('/'))
      }
    })
    const body = await response.text()
    if (!response.ok) return response.status
    assert.equal(
      response.headers.get('vx-signature'),
      sign(auth, nonce + '/' + body)
    )
    const packet = JSON.parse(body)
    assert.equal(packet.project, project)
    if (op === 'pair') secret = packet.sessionKey
    return packet
  }
  return { key, request, rec, path, qr, secret: () => secret }
}
try {
  const a = await open('todos-native', 'todos')
  const b = await open('native-go', 'inventory')
  assert.notEqual(a.rec.dir, b.rec.dir)
  assert((await b.request('pair', a.key)) === 403)
  for (const w of [a, b]) {
    assert((await w.request('pair')).sessionKey)
    await wait(
      () => !existsSync(w.path) && !existsSync(w.qr),
      'invitation files retained',
      3000
    )
    assert((await w.request('poll', w.key)) === 403)
    const msg = await w.request('poll')
    const load = f => Buffer.from(msg.generation[f], 'base64')
    checkReceipt(JSON.parse(load('receipt')), load('plan'), load('module'))
    assert(!w.rec.logs.includes(w.secret()))
    console.log(
      'Verified Nx invitation, receipt, secret rotation and QR cleanup for',
      msg.project
    )
  }
  assert((await a.request('poll', b.secret())) === 403)
  await a.request('close')
  assert((await a.request('poll')) === 403)
  assert.equal((await b.request('poll')).revision, 1)
  console.log('Verified isolation across concurrent Nx projects.')
} finally {
  stop()
  await Promise.all(children.map(x => x.done))
  for (const r of children)
    if (r.dir)
      await wait(
        () => !existsSync(r.dir),
        'CLI invitation directory remained',
        10000
      )
  console.log('Stopped only test CLI jobs and checked cleanup.')
}
