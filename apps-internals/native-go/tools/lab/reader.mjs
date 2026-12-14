import assert from 'node:assert/strict'
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

const digest = body => createHash('sha256').update(body).digest('hex')
const sign = (key, text) => createHmac('sha256', key).update(text).digest('hex')

// vx-bot/NOTE: The mini pairs on behalf of the stock Android reader. Only a verified module pair reaches adb reverse.
export const unpack = (generation, bundle) => {
  const receipt = Buffer.from(generation.receipt, 'base64')
  const plan = Buffer.from(generation.plan, 'base64')
  const hbc = Buffer.from(generation.module, 'base64')
  const info = JSON.parse(receipt)
  assert(
    info.appId === bundle &&
      info.abi === 1 &&
      info.version === 1 &&
      info.grants === '' &&
      info.backendOrigin === null
  )
  assert.deepEqual(info.surfaces, {})
  for (const k of ['androidPermissions', 'grantSources', 'rustSources'])
    assert.deepEqual(info[k], [])
  const files = new Map()
  const card = (body, name, expect) => {
    const sha256 = digest(body),
      bytes = body.length
    if (expect) assert(expect.sha256 === sha256 && expect.bytes === bytes)
    const url = '/' + sha256 + '/' + name
    files.set(url, body)
    return { url, sha256, bytes }
  }
  assert(info.plan && info.module)
  const manifest = {
    exact: 1,
    plan: card(plan, 'app.plan', info.plan),
    module: {
      native: card(hbc, 'app.hbc', info.module),
      receipt: card(receipt, 'app.module.json'),
      web: { url: '/unsupported', bytes: 0, sha256: digest('') }
    }
  }
  files.set('/', Buffer.from(JSON.stringify(manifest)))
  return files
}

// vx-bot/NOTE: A lost poll may have reached the worker. Sign the next request with a fresh counter and the last applied revision.
const transient = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'EPIPE'
])
export const pollWithRecovery = async (poll, stopped, wait = delay) => {
  for (let attempt = 0; !stopped(); attempt++) {
    try {
      await poll()
      return
    } catch (error) {
      if (!transient.has(error.code) || attempt >= 4) throw error
      if (!stopped()) await wait(250 * 2 ** attempt)
    }
  }
}

export const reader = async ({ post }, client, invite) => {
  const [project, , id, initial] = invite.code.split('.')
  assert.equal(project, invite.project)
  assert.match(project, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
  assert.equal(id, invite.id)
  assert.match(initial, /^[a-f0-9]{64}$/)
  let counter = 0,
    revision = 0,
    key = initial,
    current,
    previous,
    compileFailure = false,
    paused = false,
    stopped = false,
    failed
  const send = async op => {
    const nonce = randomBytes(16).toString('hex')
    const seq = ++counter
    const response = await post('/' + op, undefined, {
      'vx-client': Buffer.from(JSON.stringify(client)).toString('base64'),
      'vx-revision': String(revision),
      'vx-counter': String(seq),
      'vx-request': nonce,
      'vx-proof': sign(key, [id, project, op, seq, revision, nonce].join('/'))
    })
    assert.equal(response.status, 200, 'Worker rejected ' + op)
    const expected = sign(key, nonce + '/' + response.payload)
    assert(
      typeof response.signature === 'string' &&
        response.signature.length === 64 &&
        timingSafeEqual(Buffer.from(expected), Buffer.from(response.signature)),
      'Unauthenticated preview'
    )
    const packet = JSON.parse(response.payload)
    assert.equal(packet.project, project)
    if (op === 'pair') {
      assert(
        typeof packet.sessionKey === 'string' &&
          /^[0-9a-f]{64}$/.test(packet.sessionKey) &&
          packet.sessionKey !== key
      )
      key = packet.sessionKey
    }
    if (op !== 'poll') return
    assert(
      Number.isSafeInteger(packet.revision) &&
        packet.revision >= revision &&
        packet.revision > revision === Boolean(packet.generation)
    )
    assert.equal(typeof packet.failure, 'boolean')
    compileFailure = packet.failure
    if (packet.generation && !paused) {
      const files = unpack(packet.generation, client.bundle)
      previous = current
      current = files
      revision = packet.revision
    }
  }
  const next = () =>
    pollWithRecovery(
      () => send('poll'),
      () => stopped
    )
  await send('pair')
  await next()
  assert(current, 'Worker did not produce a preview')
  const server = createServer((req, res) => {
    const body = current.get(req.url) ?? previous?.get(req.url)
    if (
      stopped ||
      failed ||
      req.method !== 'GET' ||
      req.headers.origin ||
      req.headers.host !== '127.0.0.1:' + server.address().port ||
      !body
    ) {
      res.writeHead(404)
      return res.end()
    }
    res.setHeader('Cache-Control', 'no-store')
    if (req.url === '/' && compileFailure) {
      res.writeHead(500, {
        'Content-Type': 'application/vnd.exact.dev-status+json'
      })
      return res.end(
        JSON.stringify({
          exact: 1,
          status: 'failed',
          message: 'Check the Nx terminal and save again.'
        })
      )
    }
    res.setHeader(
      'Content-Type',
      req.url === '/'
        ? 'application/vnd.exact.envelope+json'
        : 'application/octet-stream'
    )
    res.end(body)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const poll = async () => {
    while (!stopped) {
      await delay(400)
      await next()
    }
  }
  const running = poll().catch(e => {
    failed = e
  })
  return {
    port: server.address().port,
    toggle: () => {
      paused = !paused
      return paused
    },
    status: () => ({ paused, revision, compileFailure }),
    check: () => {
      if (failed) throw failed
    },
    close: async () => {
      stopped = true
      server.close()
      server.closeAllConnections()
      await running
      if (!failed) await send('close')
    }
  }
}
