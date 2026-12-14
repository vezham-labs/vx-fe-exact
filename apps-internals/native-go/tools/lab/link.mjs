import assert from 'node:assert/strict'
import { X509Certificate } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { request } from 'node:https'
import { join } from 'node:path'

export const ops = ['/pair', '/poll', '/close']
export const forward = headers => {
  const result = { 'content-length': '0' }
  for (const field of [
    'vx-client',
    'vx-counter',
    'vx-proof',
    'vx-request',
    'vx-revision'
  ]) {
    assert.equal(typeof headers[field], 'string')
    result[field] = headers[field]
  }
  return result
}

// vx-bot/NOTE: The two machines exchange public certificates over the existing Rex session.
export const credentials = dir => {
  const key = join(dir, 'local.key')
  const info = lstatSync(key)
  assert(
    info.isFile() && (info.mode & 0o077) === 0,
    'Use an owner-only local TLS key'
  )
  const peer = new X509Certificate(readFileSync(join(dir, 'peer.crt')))
  return {
    options: {
      key: readFileSync(key),
      cert: readFileSync(join(dir, 'local.crt')),
      ca: peer.toString(),
      minVersion: 'TLSv1.3',
      rejectUnauthorized: true
    },
    check(socket) {
      assert(
        socket.authorized && peer.raw.equals(socket.getPeerCertificate().raw),
        'Unexpected peer certificate'
      )
    }
  }
}

export const readBody = async (stream, max) => {
  const chunks = []
  let bytes = 0
  for await (const chunk of stream) {
    bytes += chunk.length
    assert(bytes <= max, 'Oversized message')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export const connection = (dir, hostname, port, servername) => {
  const { options, check } = credentials(dir)
  const post = (path, data, headers = {}) =>
    new Promise((resolve, reject) => {
      const body = data === undefined ? '' : JSON.stringify(data)
      const req = request(
        {
          ...options,
          hostname,
          servername,
          port,
          path,
          agent: false,
          method: 'POST',
          headers: { ...headers, 'content-length': Buffer.byteLength(body) },
          // vx-bot/NOTE: These controls wait on a compiler with a 90-second deadline.
          timeout: path === '/advance' || path === '/begin' ? 105000 : 30000
        },
        async res => {
          try {
            const payload = await readBody(res, 5 * 1024 * 1024)
            resolve({
              status: res.statusCode,
              signature: res.headers['vx-signature'],
              payload
            })
          } catch (error) {
            reject(error)
          }
        }
      )
      req.on('error', reject)
      req.on('timeout', () =>
        req.destroy(
          Object.assign(new Error('Preview bridge timed out on ' + path), {
            code: 'ETIMEDOUT'
          })
        )
      )
      req.once('socket', socket =>
        socket.once('secureConnect', () => {
          try {
            check(socket)
            req.end(body)
          } catch (error) {
            req.destroy(error)
          }
        })
      )
    })
  const control = async (path, data = {}) => {
    const result = await post(path, data)
    assert.equal(
      result.status,
      200,
      'Bridge refused ' + path + ' (' + result.status + ')'
    )
    return JSON.parse(result.payload)
  }
  return { post, control }
}
