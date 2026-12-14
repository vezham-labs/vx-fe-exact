import assert from 'node:assert/strict'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { isAbsolute, join, resolve, sep } from 'node:path'

import { installMetadata } from './ipa.mjs'
import { hash, home } from './previews.mjs'
import { previewHost, transport } from './transport.mjs'

const page = readFileSync(new URL('./install.html', import.meta.url), 'utf8')
const secret = () => randomBytes(32).toString('hex')

export const readRelease = dir => {
  assert(dir && isAbsolute(dir), 'Set VX_SIGNED_OUTPUT to a private directory')
  const root = realpathSync(resolve(home, '../..'))
  const path = realpathSync(dir)
  const stat = lstatSync(dir)
  assert(
    path !== root && !path.startsWith(root + sep),
    'Keep signed files outside the checkout'
  )
  assert(
    stat.isDirectory() &&
      stat.uid === process.getuid() &&
      (stat.mode & 0o077) === 0,
    'Use an owner-only signing directory'
  )
  const read = name => {
    const file = join(path, name)
    const info = lstatSync(file)
    assert(
      info.isFile() &&
        info.nlink === 1 &&
        info.uid === stat.uid &&
        !(info.mode & 0o077),
      'Expected a private file from sign-adhoc'
    )
    return readFileSync(file)
  }
  const record = installMetadata(JSON.parse(read('install.json')))
  const ipa = read('NativeGo.ipa')
  assert(ipa.length > 0 && hash(ipa) === record.sha256, 'IPA digest mismatch')
  return { record, ipa }
}

export const endpoint = env => {
  const origin = new URL(env.VX_INSTALL_ORIGIN)
  assert(
    origin.protocol === 'https:' && origin.origin === env.VX_INSTALL_ORIGIN,
    'Use an HTTPS origin without a path or trailing slash'
  )
  const hostname = previewHost(origin.hostname)
  if (env.VX_INSTALL_PROXY_PORT) {
    const port = Number(env.VX_INSTALL_PROXY_PORT)
    assert(
      Number.isInteger(port) && port >= 1024 && port <= 65535,
      'Choose an unprivileged loopback port'
    )
    assert(
      !env.VX_INSTALL_ADDRESS &&
        !env.VX_INSTALL_TLS_KEY &&
        !env.VX_INSTALL_TLS_CERT,
      'Choose either TLS or a same-machine HTTPS proxy'
    )
    return {
      origin,
      port,
      address: '127.0.0.1',
      proxy: true,
      createListener: createServer
    }
  }
  const port = Number(origin.port || 443)
  assert(port > 0)
  return {
    origin,
    port,
    ...transport(
      { httpsHost: hostname },
      {
        VX_PREVIEW_ADDRESS: env.VX_INSTALL_ADDRESS,
        VX_PREVIEW_TLS_CERT: env.VX_INSTALL_TLS_CERT,
        VX_PREVIEW_TLS_KEY: env.VX_INSTALL_TLS_KEY
      }
    )
  }
}

// vx-bot/NOTE: iOS fetches these two resources independently of Safari's session.
const manifest = (record, url) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>items</key><array><dict>
<key>assets</key><array><dict>
<key>kind</key><string>software-package</string>
<key>url</key><string>${url}</string>
</dict></array>
<key>metadata</key><dict>
<key>bundle-identifier</key><string>${record.bundle}</string>
<key>bundle-version</key><string>${record.build}</string>
<key>kind</key><string>software</string>
<key>title</key><string>Vezham Native Go</string>
</dict></dict></array></dict></plist>`

const download = (range, ipa, send) => {
  const type = 'application/octet-stream'
  const headers = { 'Accept-Ranges': 'bytes' }
  if (!range) return send(200, type, ipa, headers)
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  const size = ipa.length
  const start = match?.[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match?.[2]))
  const end =
    match?.[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (
    !match ||
    start > end ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end)
  )
    return send(416, type, '', { 'Content-Range': 'bytes */' + size })
  return send(206, type, ipa.subarray(start, end + 1), {
    ...headers,
    'Content-Range': 'bytes ' + start + '-' + end + '/' + size
  })
}

export const installer = (
  { origin, proxy, createListener },
  { record, ipa },
  now = Date.now
) => {
  const invite = secret()
  const run = record.binarySHA256 ? randomUUID() : undefined
  const list = '/' + secret() + '/manifest.plist'
  const binary = '/' + secret() + '/NativeGo.ipa'
  const expires = Math.min(now() + 15 * 60 * 1000, Date.parse(record.expires))
  const base = origin.origin
  let used = false
  const server = createListener(
    { requestTimeout: 15000, headersTimeout: 10000 },
    (req, res) => {
      const { url, method, headers } = req
      const send = (status, type = 'text/plain', data = '', extra = {}) => {
        res.writeHead(status, {
          'Content-Type': type,
          'Content-Length': Buffer.byteLength(data),
          'Cache-Control': 'private, no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          ...extra
        })
        res.end(method === 'HEAD' ? undefined : data)
      }
      if (
        headers.host !== origin.host ||
        (proxy && headers['x-forwarded-proto'] !== 'https') ||
        now() >= expires
      )
        return send(404)
      if (
        url === '/claim' &&
        method === 'POST' &&
        headers.origin === base &&
        !used
      ) {
        const token = headers.authorization
        if (
          !/^Bearer [a-f0-9]{64}$/.test(token) ||
          !timingSafeEqual(Buffer.from(token.slice(7)), Buffer.from(invite))
        )
          return send(404)
        used = true
        return send(
          200,
          'application/json',
          JSON.stringify({
            run,
            manifest: base + list,
            version: record.version,
            build: record.build,
            expires
          })
        )
      }
      if (!['GET', 'HEAD'].includes(method)) return send(404)
      if (url === '/') {
        const nonce = randomBytes(18).toString('base64')
        return send(
          200,
          'text/html; charset=utf-8',
          page.replaceAll('__NONCE__', nonce),
          {
            'Content-Security-Policy':
              "default-src 'none'; script-src 'nonce-" +
              nonce +
              "'; style-src 'nonce-" +
              nonce +
              "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
          }
        )
      }
      if (used && url === list)
        return send(200, 'text/xml', manifest(record, base + binary))
      if (used && url === binary) return download(headers.range, ipa, send)
      return send(404)
    }
  )
  server.maxConnections = 32
  return { server, expires, run, invitation: base + '/#' + invite }
}
