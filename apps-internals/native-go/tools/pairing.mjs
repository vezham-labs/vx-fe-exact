import assert from 'node:assert/strict'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

import {
  compatibilityId,
  protocol,
  revision
} from '../../../vx/tools/native/exact3-runtime.mjs'
import { products } from './previews.mjs'

const random = n => randomBytes(n).toString('hex')
export const sign = (key, value) =>
  createHmac('sha256', key).update(value).digest('hex')
const equal = (a, b) =>
  typeof a === 'string' &&
  /^[a-f0-9]{64}$/.test(a) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))
const minute = 60_000

// vx-bot/NOTE: One worker per developer and product. The QR carries no authorization material.
export const listen = async options => {
  const { project, client } = options
  assert(Object.hasOwn(products, project), 'Unknown preview project')
  assert.equal(
    client.protocol,
    2,
    'Rebuild Native Go for the new pairing protocol'
  )
  return start(options)
}

export const previewClient = Object.freeze({
  protocol,
  exact: revision,
  target: 'aarch64-apple-darwin',
  compatibilityId
})

export const androidClient = Object.freeze({
  ...previewClient,
  target: 'aarch64-linux-android'
})

export const iosClient = Object.freeze({
  ...previewClient,
  target: 'aarch64-apple-ios-sim'
})

// vx-bot/NOTE: This local pilot never inherits the lab listener or remote hostname.
export const listenExact3 = async ({
  project,
  onInvite,
  catalog,
  client = previewClient
}) => {
  assert(
    ['todos', 'notes'].includes(project) ||
      (client === previewClient
        ? catalog?.allows(project)
        : catalog?.allowsMobile?.(project)),
    'Unknown Exact 3 preview'
  )
  assert(
    client === previewClient ||
      client === androidClient ||
      client === iosClient,
    'Unexpected preview client'
  )
  return start({ project, client, onInvite })
}

const start = async ({
  project,
  client,
  clock = Date.now,
  createListener = createServer,
  address = '127.0.0.1',
  hostname = '127.0.0.1',
  onInvite = () => undefined,
  onApplied = () => undefined,
  onChange = () => undefined
}) => {
  const identity = JSON.stringify(client)
  const server = createListener(
    { maxHeaderSize: 4096, requestTimeout: 5000, headersTimeout: 5000 },
    respond
  )
  let active,
    generation,
    failure = false,
    revision = 0,
    stopping = false
  const publish = payload => {
    assert(!stopping)
    assert(Buffer.byteLength(JSON.stringify(payload)) < 4 * 1024 * 1024)
    generation = payload
    revision++
    failure = false
  }
  const issue = () => {
    const id = random(16),
      key = random(32),
      port = server.address().port
    const expires = clock() + 2 * minute
    active = { id, key, expires, paired: false, counter: 0 }
    onInvite({
      id,
      port,
      project,
      expires,
      invitation:
        'vxnativego://pair/' + project + '?port=' + port + '&id=' + id,
      code: project + '.' + port + '.' + id + '.' + key
    })
  }
  const revoke = () => {
    active = undefined
    if (!stopping) issue()
  }
  function respond(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    const end = (status, value = {}) => {
      res.writeHead(status)
      res.end(JSON.stringify(value))
    }
    const session = active
    if (
      !session ||
      req.headers.origin ||
      req.headers.host !== hostname + ':' + server.address().port ||
      req.method !== 'POST' ||
      req.headers['transfer-encoding'] ||
      Number(req.headers['content-length'] ?? 0) !== 0
    )
      return end(403)
    const op = req.url.slice(1)
    if (!['pair', 'poll', 'close'].includes(op)) return end(404)
    const counter = Number(req.headers['vx-counter'])
    const since = Number(req.headers['vx-revision'])
    const requestID = req.headers['vx-request']
    if (
      !Number.isSafeInteger(counter) ||
      counter <= session.counter ||
      !Number.isSafeInteger(since) ||
      since < 0 ||
      !/^[a-f0-9]{32}$/.test(requestID)
    )
      return end(409)
    const message = [session.id, project, op, counter, since, requestID].join(
      '/'
    )
    if (!equal(req.headers['vx-proof'], sign(session.key, message)))
      return end(403)
    if (clock() >= session.expires) {
      revoke()
      return end(410)
    }
    if (req.headers['vx-client'] !== Buffer.from(identity).toString('base64'))
      return end(412)
    if ((op === 'pair') === session.paired) return end(409)
    session.counter = counter
    const signingKey = session.key
    let response
    if (op === 'pair') {
      session.paired = true
      session.key = random(32)
      session.expires = clock() + 15000
      onChange('paired')
      response = { project, sessionKey: session.key }
    } else {
      if (!session.confirmed && op === 'poll') {
        session.confirmed = true
        session.expires = clock() + 60 * minute
      }
      if (op === 'poll' && since > 0 && since === revision) onApplied(since)
      response = {
        project,
        revision,
        failure,
        generation:
          since === revision || op === 'close' ? null : (generation ?? null)
      }
    }
    const body = JSON.stringify(response)
    res.setHeader('vx-signature', sign(signingKey, requestID + '/' + body))
    res.writeHead(200)
    res.end(body)
    if (op === 'close') {
      onChange('closed')
      revoke()
    }
  }
  server.listen(0, address)
  await once(server, 'listening')
  try {
    issue()
  } catch (error) {
    server.close()
    throw error
  }
  const timer = setInterval(() => {
    if (active && clock() >= active.expires) {
      onChange('expired')
      revoke()
    }
  }, 1000)
  timer.unref()
  return {
    publish,
    failed: () => {
      failure = true
    },
    revoke,
    close: async () => {
      stopping = true
      active = undefined
      generation = undefined
      clearInterval(timer)
      server.closeAllConnections()
      await new Promise(resolve => server.close(resolve))
    }
  }
}
