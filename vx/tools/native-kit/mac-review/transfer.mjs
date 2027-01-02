import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { X509Certificate, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

import { digest } from './inputs.mjs'

const token = () => randomBytes(32).toString('hex')
const local = name => readFileSync(join(import.meta.dirname, name), 'utf8')
export const address = (configured, interfaces = networkInterfaces()) => {
  const candidates = Object.entries(interfaces).flatMap(([name, list]) =>
    list
      .filter(
        i =>
          !i.internal &&
          isIPv4(i.address) &&
          /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(i.address)
      )
      .map(i => ({ name, ip: i.address }))
  )
  const choices = configured
    ? candidates.filter(i => i.ip === configured)
    : candidates.filter(i => i.name === 'en0')
  const [entry] =
    choices.length === 1
      ? choices
      : !configured && candidates.length === 1
        ? candidates
        : []
  assert(
    entry,
    'Set VX_MAC_REVIEW_ADDRESS to this Mac’s private LAN IPv4 address'
  )
  return entry.ip
}
export const checkNetwork = (ip, interfaces = networkInterfaces()) => {
  const connected = Object.values(interfaces).some(entries =>
    entries.some(entry => entry.address === ip && !entry.internal)
  )
  assert(
    connected,
    'This Mac changed networks. Reconnect both Macs to the same LAN and rerun after the Rex job exits.'
  )
}

const startRex = (file, manual) => {
  if (!manual) {
    try {
      execFileSync(
        '/usr/bin/osascript',
        [
          join(import.meta.dirname, 'rex.applescript'),
          process.env.VX_REX_SESSION || 'wandering-cove',
          process.env.VX_REX_HOST || 'vezham-lab-mini',
          file
        ],
        { timeout: 35000, stdio: ['ignore', 'pipe', 'pipe'] }
      )
      console.log('Requested a fresh Rex tab on the mini')
      return
    } catch (error) {
      console.warn(
        'Rex dispatch unavailable.',
        error.stderr?.toString().split('\n')[0]?.slice(0, 275)
      )
    }
  }
  console.log(
    'Run the single line from this private file in the lab mini’s Rex shell within five minutes. Do not share it.\n' +
      file
  )
}
export const bootCommand = (url, pin, hash, host) => {
  assert.match(host, /^[a-zA-Z0-9-]+$/)
  return [
    '(umask 077; set -e',
    'test "$(/usr/sbin/scutil --get LocalHostName)" = "' + host + '"',
    'd=$(/usr/bin/mktemp -d /private/tmp/vx-mac.XXXXXXXX)',
    'trap \'/bin/rm -rf -- "$d"\' EXIT',
    'cd "$d"',
    "/usr/bin/curl --disable --noproxy '*' -fsSk --pinnedpubkey '" +
      pin +
      "' --connect-timeout 12 --max-time 90 '" +
      url +
      "' -o job.mjs",
    "echo '" + hash + "  job.mjs' | /usr/bin/shasum -a 256 -c -",
    'node job.mjs)'
  ].join('; ')
}

export const exchange = async (job, dir, manual) => {
  const ip = address(process.env.VX_MAC_REVIEW_ADDRESS)
  const keyFile = join(dir, 'key.pem'),
    certFile = join(dir, 'cert.pem')
  execFileSync(
    '/usr/bin/openssl',
    [
      'req',
      '-x509',
      '-nodes',
      '-newkey',
      'rsa:2048',
      '-days',
      '1',
      '-subj',
      '/CN=vx-mac-review',
      '-keyout',
      keyFile,
      '-out',
      certFile
    ],
    { stdio: 'pipe' }
  )
  const cert = readFileSync(certFile)
  const publicKey = new X509Certificate(cert).publicKey.export({
    type: 'spki',
    format: 'der'
  })
  const pin =
    'sha256//' + Buffer.from(digest(publicKey), 'hex').toString('base64')
  const server = createServer({
    key: readFileSync(keyFile),
    cert,
    minVersion: 'TLSv1.2'
  })
  rmSync(keyFile)
  server.listen(0, ip)
  await once(server, 'listening')
  const base = 'https://' + ip + ':' + server.address().port
  const download = '/' + token(),
    upload = '/' + token() + '/'
  const ready = Promise.withResolvers()
  const boot = join(dir, 'rex.txt')
  const timeout = ms =>
    setTimeout(() => {
      ready.reject(Error('Mini review timed out. Inspect the new Rex tab.'))
      server.closeAllConnections()
    }, ms)
  let timer = timeout(300000)
  const network = setInterval(() => {
    try {
      checkNetwork(ip)
    } catch (error) {
      ready.reject(error)
      server.closeAllConnections()
    }
  }, 5000)
  try {
    const worker =
      local('worker.mjs') +
      '\nbuild(' +
      JSON.stringify({
        ...job,
        prepare: local('prepare.sh'),
        pin,
        endpoint: base + upload.slice(0, -1)
      }) +
      ')\n'
    const command = bootCommand(
      base + download,
      pin,
      digest(worker),
      process.env.VX_MAC_REVIEW_HOSTNAME || 'lab-vezham'
    )
    writeFileSync(boot, command, { mode: 0o600 })
    let peer,
      report,
      busy = false
    server.on('request', async (req, res) => {
      if (!peer && req.method === 'GET' && req.url === download) {
        peer = req.socket.remoteAddress
        clearTimeout(timer)
        timer = timeout(45 * 60000)
        res.writeHead(200, { 'Cache-Control': 'no-store' }).end(worker)
        return
      }
      const part = req.url.slice(upload.length)
      if (
        !peer ||
        busy ||
        peer !== req.socket.remoteAddress ||
        req.method !== 'POST' ||
        !req.url.startsWith(upload) ||
        !['status', 'error', 'report', 'archive'].includes(part)
      ) {
        res.writeHead(404).end()
        return
      }
      busy = true
      try {
        const limit = part === 'archive' ? 192 * 1024 * 1024 : 65536
        const chunks = []
        let length = 0
        for await (const chunk of req) {
          length += chunk.length
          assert(length <= limit, 'Oversized mini response')
          chunks.push(chunk)
        }
        const bytes = Buffer.concat(chunks)
        if (part === 'report') {
          assert(!report)
          report = JSON.parse(bytes)
          assert.deepEqual(report.info, job.info)
          assert.match(report.executable, /^[0-9a-f]{64}$/)
        }
        if (part === 'archive') {
          assert.equal(
            digest(bytes),
            report?.archive,
            'Archive checksum mismatch'
          )
          writeFileSync(join(dir, 'review.zip'), bytes, { flag: 'wx' })
        }
        res.writeHead(200).end()
        const line = () =>
          bytes
            .toString()
            .replaceAll(/\p{Cc}/gu, ' ')
            .slice(0, 450)
        if (part === 'status') console.log(line())
        if (part === 'error')
          ready.reject(Error('Mini build failed. ' + line()))
        if (part === 'archive') ready.resolve(report)
      } catch (error) {
        res.writeHead(400).end()
        ready.reject(error)
      } finally {
        busy = false
      }
    })
    console.log('Awaiting the mini over pinned HTTPS on', ip)
    startRex(boot, manual)
    return await ready.promise
  } finally {
    clearTimeout(timer)
    clearInterval(network)
    server.close()
    server.closeIdleConnections()
    rmSync(boot, { force: true })
  }
}
