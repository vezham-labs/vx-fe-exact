import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { request } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { listen, sign } from './pairing.mjs'
import { previewHost, privateAddress, transport } from './transport.mjs'

test('preview endpoints need a trusted name and an explicit private interface', () => {
  assert.deepEqual(transport({}, {}), {})
  assert.throws(() => transport({}, { VX_PREVIEW_ADDRESS: '10.0.0.1' }))
  for (const name of [
    'localhost',
    '127.0.0.1',
    'a.b:1',
    'a.b/other',
    'https://a.b',
    'a.b?x',
    'a@b.c',
    'a..b',
    'a.*'
  ])
    assert.throws(() => previewHost(name))
  for (const address of [
    '0.0.0.0',
    '192.169.1.1',
    '172.32.2.1',
    '8.8.8.8',
    '::',
    '127.0.0.2'
  ])
    assert.throws(() => privateAddress(address))
  assert.equal(privateAddress('10.1.2.3'), '10.1.2.3')
})

test('TLS pairing checks the certificate and proves the response over loopback', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'go-tls-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const key = join(dir, 'ephemeral.key'),
    cert = join(dir, 'ephemeral.pem')
  const host = 'worker.example.invalid'
  const env = {
    VX_PREVIEW_ADDRESS: '127.0.0.1',
    VX_PREVIEW_TLS_KEY: key,
    VX_PREVIEW_TLS_CERT: cert
  }
  const client = { protocol: 2, httpsHost: host }
  const config = join(dir, 'test.conf')
  writeFileSync(
    config,
    '[req]\ndistinguished_name=subject\nx509_extensions=ext\n[subject]\n[ext]\nsubjectAltName=DNS:' +
      host +
      '\n'
  )
  execFileSync(
    'openssl',
    [
      'req',
      '-new',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-x509',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=' + host,
      '-config',
      config
    ],
    { stdio: 'ignore' }
  )
  chmodSync(key, 0o600)
  assert.throws(() => transport({ httpsHost: 'wrong.example.invalid' }, env))
  let invitation
  const server = await listen({
    project: 'todos',
    client,
    ...transport(client, env),
    onInvite: value => {
      invitation = value
    }
  })
  t.after(() => server.close())
  const nonce = 'f'.repeat(32),
    secret = invitation.code.split('.').at(-1)
  const proof = sign(
    secret,
    [invitation.id, 'todos', 'pair', 1, 0, nonce].join('/')
  )
  const payload = await new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port: invitation.port,
        servername: host,
        path: '/pair',
        method: 'POST',
        ca: readFileSync(cert),
        headers: {
          host: host + ':' + invitation.port,
          'vx-counter': '1',
          'vx-request': nonce,
          'vx-revision': '0',
          'vx-proof': proof,
          'vx-client': Buffer.from(JSON.stringify(client)).toString('base64')
        }
      },
      res => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', part => {
          data += part
        })
        res.on('end', () =>
          resolve({ data, headers: res.headers, status: res.statusCode })
        )
      }
    )
    req.once('error', reject)
    req.end()
  })
  assert.equal(payload.status, 200)
  assert.equal(
    payload.headers['vx-signature'],
    sign(secret, nonce + '/' + payload.data)
  )
  assert.equal(JSON.parse(payload.data).project, 'todos')
})
