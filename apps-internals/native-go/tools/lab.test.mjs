import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { checkTextSize, showSimulator } from './lab/apple.mjs'
import { connection, credentials, forward } from './lab/link.mjs'
import { checkAndroidAction, checkCounter, monitor } from './lab/probe.mjs'
import { pollWithRecovery } from './lab/reader.mjs'
import { fixture } from './lab/source.mjs'
import { products } from './previews.mjs'
import { testCertificate } from './test-certificate.mjs'

test('simulator checks edit the Contract and shared rule separately in a disposable workspace', t => {
  const copy = fixture()
  t.after(copy.close)
  const original = readFileSync(join(products.todos, 'app.contract'))
  assert.throws(() => copy.advance(2))
  copy.advance(1)
  assert.throws(() => copy.advance(1))
  copy.advance(2)
  copy.advance(3)
  assert.throws(() => copy.advance(4))
  const [base, view, shared, restored] = copy.versions
  assert.deepEqual(restored, base)
  assert.notEqual(view.contract, base.contract)
  assert.equal(view.shared, base.shared)
  assert.equal(shared.contract, view.contract)
  assert.notEqual(shared.shared, view.shared)
  assert.deepEqual(original, readFileSync(join(products.todos, 'app.contract')))
})

test('the bridge forwards only preview proof fields', () => {
  const headers = {
    'vx-client': 'client',
    'vx-counter': '1',
    'vx-proof': 'proof',
    'vx-request': 'req',
    'vx-revision': '0'
  }
  assert.deepEqual(
    forward({ ...headers, authorization: 'ignored', cookie: 'ignored' }),
    { ...headers, 'content-length': '0' }
  )
  assert.throws(() => forward({}))
})

test('a lab server only accepts the designated client certificate', async t => {
  const create = () => {
    const files = testCertificate(t)
    const dir = dirname(files.cert)
    copyFileSync(files.key, join(dir, 'local.key'))
    copyFileSync(files.cert, join(dir, 'local.crt'))
    return { dir, ...files }
  }
  const host = create(),
    mini = create(),
    other = create()
  copyFileSync(mini.cert, join(host.dir, 'peer.crt'))
  for (const client of [mini, other])
    copyFileSync(host.cert, join(client.dir, 'peer.crt'))
  const { options, check } = credentials(host.dir)
  let accepted = 0
  const srv = createServer({ ...options, requestCert: true }, (req, res) => {
    check(req.socket)
    accepted++
    res.end('{}')
  })
  srv.listen(0, '127.0.0.1')
  await once(srv, 'listening')
  t.after(() => srv.close())
  const call = who =>
    connection(who.dir, '127.0.0.1', srv.address().port, host.host).control(
      '/status'
    )
  assert.deepEqual(await call(mini), {})
  await assert.rejects(call(other))
  assert.equal(accepted, 1)
})

test('only temporary poll failures can retry, with a bounded delay and immediate cancellation', async () => {
  const failure = code => Object.assign(new Error('test'), { code })
  for (const code of [
    'ERR_ASSERTION',
    'ERR_TLS_CERT_ALTNAME_INVALID',
    'CERT_HAS_EXPIRED'
  ]) {
    let calls = 0
    await assert.rejects(
      pollWithRecovery(
        async () => {
          calls++
          throw failure(code)
        },
        () => false
      ),
      { code }
    )
    assert.equal(calls, 1)
  }
  let calls = 0
  const waits = []
  const reset = async () => {
    calls++
    throw failure('ECONNRESET')
  }
  await assert.rejects(
    pollWithRecovery(
      reset,
      () => false,
      ms => waits.push(ms)
    ),
    { code: 'ECONNRESET' }
  )
  assert.equal(calls, 5)
  assert.deepEqual(waits, [250, 500, 1000, 2000])
  let stopped = false
  calls = 0
  await pollWithRecovery(
    reset,
    () => stopped,
    () => {
      stopped = true
    }
  )
  assert.equal(calls, 1)
})

test('Apple Home keeps the lab active after the live project disconnects', async () => {
  let paired = true
  let reachedHome = false
  await monitor({
    build: { id: 'session' },
    stream: { setTimeout: () => undefined, destroyed: false },
    check: () => undefined,
    control: () => {
      const status = { id: 'session', paired, confirmed: 1 }
      paired = false
      return status
    },
    command: () => {
      reachedHome = true
      return 'quit'
    }
  })
  assert.equal(reachedHome, true)
})

test('generated counter verification observes both live edits, state retention and restored behavior', async () => {
  const run = async badIncrement => {
    let revision = 1,
      value = 0
    const text = () =>
      (revision === 2 || revision === 3 ? 'Edited ' : '') + value
    return checkCounter({
      settle: async () => assert(Number.isInteger(value)),
      check: () => assert(revision >= 1 && revision <= 4),
      node: async id =>
        id === 'value' ? { props: { text: text() } } : { id: 7 },
      ask: async op => {
        assert.deepEqual(op, { op: 'tap', id: 7 })
        value += revision === 3 && !badIncrement ? 7 : 1
      },
      control: async (path, body) => {
        if (path === '/status') return { paired: true, confirmed: revision }
        assert.equal(path, '/advance')
        assert.equal(body.next, revision)
        revision++
        if (revision !== 2) value = 0
      }
    })
  }
  assert.deepEqual(await run(false), {
    counts: ['0', 'Edited 2', 'Edited 7', '0'],
    taps: ['1', '2', 'Edited 7', '1'],
    retained: true
  })
  await assert.rejects(run(true), { code: 'ERR_ASSERTION' })
})

test('automated checks run headless and interactive previews open the selected simulator', () => {
  const calls = []
  const cli = (...args) => calls.push(args)
  const opts = { cli, mode: 'verify', udid: 'selected-device', automatic: true }
  showSimulator(opts)
  assert.deepEqual(calls, [])
  showSimulator({ ...opts, automatic: false })
  assert.deepEqual(calls[0], [
    'open',
    '-a',
    'Simulator',
    '--args',
    '-CurrentDeviceUDID',
    opts.udid
  ])
  const deviceHub = (...args) => {
    cli(...args)
    if (args[1] === '-a') throw new Error('Simulator unavailable')
  }
  showSimulator({ ...opts, mode: 'dev', cli: deviceHub })
  assert.deepEqual(calls[1], calls[0])
  assert.deepEqual(calls[2], [
    'open',
    'devices://device/open?id=selected-device'
  ])
  assert.throws(
    () =>
      showSimulator({
        ...opts,
        mode: 'dev',
        cli: () => {
          throw new Error('no GUI')
        }
      }),
    /no GUI/
  )
})

test('the iPad check restores text size on failure and rejects unrecognized settings', async () => {
  let value = 'extra-extra-large'
  const size = setting => {
    if (setting) value = setting
    return value
  }
  await assert.rejects(
    checkTextSize(size, () => {
      assert.equal(value, 'accessibility-large')
      throw new Error('interrupted')
    }),
    /interrupted/
  )
  assert.equal(value, 'extra-extra-large')
  value = 'unsupported'
  await assert.rejects(
    checkTextSize(size, () => assert.fail('unexpected preview'))
  )
  assert.equal(value, 'unsupported')
})

test('Android inline actions must be visible and within the viewport', () => {
  const viewport = { w: 400, h: 850 }
  const action = { id: 17, x: 300, y: 426, w: 92, h: 48 }
  const check = row => checkAndroidAction({ nodes: [row], viewport }, 17)
  check(action)
  for (const invalid of [
    { id: 19 },
    { enabled: false },
    { visible: false },
    { x: 318 },
    { h: 0 },
    { y: 837 }
  ]) {
    assert.throws(() => check({ ...action, ...invalid }))
  }
})
