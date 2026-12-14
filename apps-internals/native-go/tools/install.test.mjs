import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { get as httpGet } from 'node:http'
import { request } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

import { endpoint, installer, readRelease } from './install.mjs'
import { hash } from './previews.mjs'
import { testCertificate } from './test-certificate.mjs'

const origin = 'https://worker.example.invalid:8443'
const proxy = { VX_INSTALL_ORIGIN: origin, VX_INSTALL_PROXY_PORT: '8632' }
const fixture = t => {
  const dir = mkdtempSync(join(tmpdir(), 'ng-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const ipa = Buffer.from('fixture IPA for transfer tests')
  const record = {
    method: 'adhoc',
    bundle: 'app.vezham.native.go',
    target: 'aarch64-apple-ios',
    commit: 'a'.repeat(40),
    version: '1.0',
    build: '9',
    binarySHA256: 'd'.repeat(64),
    sha256: hash(ipa),
    expires: new Date(Date.now() + 3600000).toISOString()
  }
  const file = join(dir, 'NativeGo.ipa')
  writeFileSync(file, ipa, { mode: 0o600 })
  writeFileSync(join(dir, 'install.json'), JSON.stringify(record), {
    mode: 0o600
  })
  return { dir, file, record, ipa }
}

test('install endpoints refuse insecure and ambiguous URLs, unsafe binds and altered output', t => {
  const { dir, file } = fixture(t)
  for (const value of [
    'http://example.org',
    origin + '/',
    origin + '?x',
    origin + '/other',
    'https://account@worker.example.invalid',
    'https://127.0.0.1',
    'https://host.test#token'
  ])
    assert.throws(() => endpoint({ ...proxy, VX_INSTALL_ORIGIN: value }))
  for (const value of [
    { VX_INSTALL_PROXY_PORT: '0' },
    { VX_INSTALL_ADDRESS: '0.0.0.0' },
    { VX_INSTALL_TLS_KEY: 'unused' }
  ])
    assert.throws(() => endpoint({ ...proxy, ...value }))
  assert.equal(endpoint(proxy).address, '127.0.0.1')
  chmodSync(file, 0o644)
  assert.throws(() => readRelease(dir), /private file/)
  chmodSync(file, 0o600)
  writeFileSync(file, 'changed')
  assert.throws(() => readRelease(dir), /digest/)
})

test('a single HTTPS invitation produces the iOS manifest, private package and retry ranges', async t => {
  const { dir, ipa, file } = fixture(t)
  const { host, key, cert } = testCertificate(t)
  const config = endpoint({
    VX_INSTALL_ORIGIN: origin,
    VX_INSTALL_ADDRESS: '127.0.0.1',
    VX_INSTALL_TLS_CERT: cert,
    VX_INSTALL_TLS_KEY: key
  })
  let now = Date.now()
  const { server, invitation, expires, run } = installer(
    config,
    readRelease(dir),
    () => now
  )
  writeFileSync(file, 'replacement')
  assert.equal(expires - now, 900000)
  server.listen(0, config.address)
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const ca = readFileSync(cert)
  const get = (path, method = 'GET', headers = {}) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: config.address,
          port: server.address().port,
          servername: host,
          ca,
          method,
          path,
          headers: { host: config.origin.host, ...headers }
        },
        res => {
          const buffers = []
          res.on('data', b => buffers.push(b))
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(buffers).toString()
            })
          )
        }
      )
      req.on('error', reject)
      req.end()
    })
  const token = new URL(invitation).hash.slice(1)
  const auth = { origin, authorization: 'Bearer ' + token }
  const page = await get('/')
  assert.equal(page.status, 200)
  assert(!page.body.includes(token))
  assert.match(page.headers['content-security-policy'], /script-src 'nonce-/)
  assert.equal(page.headers['referrer-policy'], 'no-referrer')
  for (const path of [
    '/install.json',
    '/manifest.plist',
    '/NativeGo.ipa',
    '/claim',
    '/' + token + '/NativeGo.ipa'
  ])
    assert.equal((await get(path)).status, 404)
  for (const extra of [
    { host: 'other.invalid' },
    { origin: 'https://other.invalid' },
    { authorization: 'Bearer ' + 'b'.repeat(64) }
  ])
    assert.equal(
      (await get('/claim', 'POST', { ...auth, ...extra })).status,
      404
    )

  const elements = {
    status: {},
    install: {
      hidden: true,
      removeAttribute(name) {
        delete this[name]
      }
    },
    verify: {
      hidden: true,
      removeAttribute(name) {
        delete this[name]
      }
    },
    help: {}
  }
  const script = page.body.match(
    /<script nonce="[^"]+">([\s\S]*?)<\/script>/
  )[1]
  let removed = false,
    expire
  await runInNewContext(script, {
    URL,
    location: new URL(invitation),
    history: {
      replaceState: (_a, _b, url) => {
        removed = url === '/'
      }
    },
    document: { getElementById: id => elements[id] },
    setTimeout: fn => {
      expire = fn
    },
    fetch: async (path, opts) => {
      assert(removed)
      const res = await get(path, opts.method, { ...opts.headers, origin })
      return { ok: res.status === 200, json: () => JSON.parse(res.body) }
    }
  })
  assert.equal(elements.install.hidden, false)
  assert.equal(elements.verify.href, 'vxnativego://verify/' + run)
  assert.match(run, /^[0-9a-f-]{36}$/)
  assert.equal((await get('/claim', 'POST', auth)).status, 404)
  const link = new URL(elements.install.href)
  assert.equal(link.protocol, 'itms-services:')
  assert.equal(link.searchParams.get('action'), 'download-manifest')
  const list = new URL(link.searchParams.get('url'))
  assert.equal(list.origin, origin)
  assert(!list.pathname.includes(token))
  const xml = await get(list.pathname)
  assert.equal(xml.headers['content-type'], 'text/xml')
  assert.match(xml.headers['cache-control'], /no-store/)
  const [item] = JSON.parse(
    execFileSync(
      'python3',
      [
        '-c',
        'import plistlib,json,sys;print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))'
      ],
      { input: xml.body, encoding: 'utf8' }
    )
  ).items
  assert.deepEqual(item.metadata, {
    'bundle-identifier': 'app.vezham.native.go',
    'bundle-version': '9',
    kind: 'software',
    title: 'Vezham Native Go'
  })
  assert.equal(item.assets[0].kind, 'software-package')
  const url = new URL(item.assets[0].url)
  assert.equal(url.origin, origin)
  assert.notEqual(url.pathname.split('/')[1], list.pathname.split('/')[1])
  assert.equal(
    (await get(list.pathname.replace('manifest.plist', 'NativeGo.ipa'))).status,
    404
  )
  const head = await get(url.pathname, 'HEAD')
  assert.equal(head.body, '')
  assert.equal(head.headers['content-type'], 'application/octet-stream')
  assert.equal(Number(head.headers['content-length']), ipa.length)
  assert.equal((await get(url.pathname)).body, ipa.toString())
  for (const [range, expected] of [
    ['bytes=0-1', 'fi'],
    ['bytes=-5', 'tests'],
    ['bytes=8-', ipa.toString().slice(8)]
  ]) {
    const res = await get(url.pathname, 'GET', { range })
    assert.equal(res.status, 206)
    assert.equal(res.body, expected)
  }
  for (const range of [
    'bytes=',
    'bytes=100-',
    'bytes=-0',
    'bytes=4-1',
    'bytes=1-3,5-6'
  ])
    assert.equal((await get(url.pathname, 'GET', { range })).status, 416)
  expire()
  assert.equal(elements.install.href, undefined)
  assert.equal(elements.verify.href, undefined)
  assert.equal(elements.install.hidden, true)
  now = expires
  for (const path of [list.pathname, url.pathname, '/'])
    assert.equal((await get(path)).status, 404)
})

test('a proxy must forward HTTPS and preserve the public host, even on loopback', async t => {
  const { dir } = fixture(t)
  const config = endpoint(proxy)
  const release = readRelease(dir)
  const { server, expires } = installer(
    config,
    release,
    () => Date.parse(release.record.expires) - 60000
  )
  assert.equal(expires, Date.parse(release.record.expires))
  server.listen(0, config.address)
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const address = 'http://127.0.0.1:' + server.address().port
  const status = headers =>
    new Promise((resolve, reject) =>
      httpGet(address, { headers }, res => {
        res.resume()
        resolve(res.statusCode)
      }).on('error', reject)
    )
  assert.equal(await status({ host: config.origin.host }), 404)
  assert.equal(await status({ 'x-forwarded-proto': 'https' }), 404)
  assert.equal(
    await status({ host: config.origin.host, 'x-forwarded-proto': 'https' }),
    200
  )
})

test('Ad Hoc reports must match this invitation, the signed binary and the expected hardware family', t => {
  const { dir, record } = fixture(t)
  const report = join(dir, 'report.json')
  const run = randomUUID()
  const payload = {
    run,
    family: 'iphone',
    system: 'test fixture',
    bundle: record.bundle,
    commit: record.commit,
    events: ['todos', 'inventory', 'todos'].map((project, index) => ({
      sequence: index + 1,
      project,
      sessions: 1,
      pid: 32,
      binarySHA256: record.binarySHA256
    }))
  }
  const check = (over = {}) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./check-adhoc.mjs', import.meta.url))],
      {
        env: {
          VX_SWITCH_REPORT: report,
          VX_SIGNED_OUTPUT: dir,
          VX_SWITCH_RUN: run,
          VX_DEVICE_FAMILY: 'iphone',
          ...over
        },
        encoding: 'utf8',
        timeout: 5000
      }
    )
  writeFileSync(report, JSON.stringify(payload))
  const result = check()
  assert.equal(result.status, 0, result.stderr)
  assert.equal(check({ VX_SWITCH_RUN: randomUUID() }).status, 1)
  assert.equal(check({ VX_DEVICE_FAMILY: 'ipad' }).status, 1)
  payload.events[2].binarySHA256 = 'a'.repeat(64)
  writeFileSync(report, JSON.stringify(payload))
  assert.equal(check().status, 1)
})
