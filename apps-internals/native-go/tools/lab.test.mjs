import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { connection, credentials, forward } from './lab/link.mjs'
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
