import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { renameSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { join } from 'node:path'

import { containsCredential } from './account-fixture.mjs'

const random = () => randomBytes(32).toString('base64url')
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const keys = () => generateKeyPairSync('ec', { namedCurve: 'P-256' })
const reply = (res, data) => {
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  })
  res.end(JSON.stringify(data))
}
const verifyDelivery = async (response, status) => {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert(!response.headers.has('set-cookie'))
  assert(!response.headers.has('exact-login'))
  assert.equal((await response.arrayBuffer()).byteLength, 0)
  return status
}
const issuerServer = ({ origin, client, secret, secrets, logout, native }) => {
  let pair = keys()
  let kid = random()
  let fetches = 0
  let sid
  const other = keys().privateKey
  const pending = new Map()
  const states = new Set()
  const nonces = new Set()
  const challenges = new Set()
  let fault,
    subject = 'subject-01',
    exchanges = 0,
    failure,
    issuer
  const signed = (values, typ, invalid) => {
    const payload = encode({ alg: 'ES256', kid, typ }) + '.' + encode(values)
    const signature = sign('sha256', Buffer.from(payload), {
      key: invalid ? other : pair.privateKey,
      dsaEncoding: 'ieee-p1363'
    })
    return payload + '.' + signature.toString('base64url')
  }
  const send = async (req, res) => {
    assert(!req.headers.cookie)
    const { pathname, searchParams: q } = new URL(req.url, issuer)
    // vx-bot/NOTE: Native and web share an issuer. Keep the public code exchange separate from browser client authentication.
    if (
      native &&
      ((pathname === '/authorize' && q.get('client_id') !== client) ||
        (pathname === '/token' && !req.headers.authorization) ||
        pathname === '/revoke' ||
        pathname === '/introspect')
    )
      return native.serve(req, res)
    if (pathname === '/.well-known/openid-configuration')
      return reply(res, {
        issuer,
        backchannel_logout_supported: logout,
        backchannel_logout_session_supported: logout,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/keys',
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256']
      })
    if (pathname === '/keys') {
      fetches++
      return reply(res, {
        keys: [
          {
            ...pair.publicKey.export({ format: 'jwk' }),
            kid,
            alg: 'ES256',
            use: 'sig'
          }
        ]
      })
    }
    const redirect = origin + '/auth/callback'
    if (pathname === '/authorize') {
      assert(
        q.get('client_id') === client && q.get('redirect_uri') === redirect
      )
      assert(q.get('response_type') === 'code' && q.get('scope') === 'openid')
      assert(q.get('code_challenge_method') === 'S256')
      const state = q.get('state'),
        nonce = q.get('nonce'),
        challenge = q.get('code_challenge')
      for (const [value, seen] of [
        [state, states],
        [nonce, nonces],
        [challenge, challenges]
      ]) {
        assert(value && value.length >= 32 && !seen.has(value))
        seen.add(value)
      }
      const code = random()
      pending.set(code, { challenge, nonce, fault, subject })
      const callback = new URL(redirect)
      callback.searchParams.set('code', code)
      callback.searchParams.set('state', fault === 'state' ? random() : state)
      callback.searchParams.set('iss', issuer)
      res.writeHead(303, {
        Location: callback.href,
        'Cache-Control': 'no-store'
      })
      return res.end()
    }
    if (pathname !== '/token') return res.writeHead(404).end()
    assert(
      req.method === 'POST' &&
        req.headers.authorization ===
          'Basic ' + Buffer.from(client + ':' + secret).toString('base64')
    )
    let body = ''
    for await (const chunk of req) body += chunk
    const data = new URLSearchParams(body)
    assert(
      data.get('grant_type') === 'authorization_code' &&
        data.get('redirect_uri') === redirect
    )
    const code = data.get('code')
    const login = pending.get(code)
    assert(login && pending.delete(code))
    const proof = createHash('sha256')
      .update(data.get('code_verifier'))
      .digest('base64url')
    assert(proof === login.challenge)
    exchanges++
    const now = Math.floor(Date.now() / 1000)
    sid = random()
    secrets.add(sid)
    const values = {
      ...(logout ? { sid } : {}),
      iss: issuer,
      sub: login.subject,
      aud: client,
      iat: now,
      exp: now + 300,
      nonce: login.nonce,
      ...{
        nonce: { nonce: random() },
        issuer: { iss: issuer + '/other' },
        audience: { aud: 'other-client' },
        expired: { exp: now - 1 },
        short: { exp: now + 6 },
        party: { azp: 'other-client' }
      }[login.fault]
    }
    const id = signed(values, 'JWT', login.fault === 'signature')
    const access = random()
    secrets.add(id)
    secrets.add(access)
    return reply(res, {
      id_token: id,
      access_token: access,
      token_type: 'Bearer',
      expires_in: 300
    })
  }
  const server = createServer((req, res) =>
    send(req, res).catch(() => {
      failure = true
      res.writeHead(400).end()
    })
  )
  return {
    async start(bind) {
      issuer = await bind(server)
      native?.attach(issuer)
      return issuer
    },
    stop() {
      server.close()
      server.closeAllConnections()
    },
    session() {
      assert(logout && sid)
      return sid
    },
    notification(selectors, fault) {
      assert(logout)
      const now = Math.floor(Date.now() / 1000)
      const token = signed(
        {
          iss: issuer,
          aud: client,
          iat: now,
          exp: now + 120,
          jti: random(),
          events: { 'http://schemas.openid.net/event/backchannel-logout': {} },
          ...selectors,
          ...{
            issuer: { iss: issuer + '/other' },
            audience: { aud: 'other-client' },
            expired: { exp: now - 1 },
            future: { iat: now + 90 },
            stale: { iat: now - 400 },
            nonce: { nonce: random() },
            missingId: { jti: undefined },
            event: { events: {} },
            blankSession: { sid: null }
          }[fault]
        },
        'logout+jwt',
        fault === 'signature'
      )
      secrets.add(token)
      return async () => {
        const response = await fetch(origin + '/auth/backchannel-logout', {
          method: 'POST',
          body: new URLSearchParams({ logout_token: token }),
          redirect: 'error',
          signal: AbortSignal.timeout(10000)
        })
        if (!response.ok) return verifyDelivery(response, 400)
        return verifyDelivery(response, 200)
      }
    },
    rotate() {
      pair = keys()
      kid = random()
    },
    keyFetches() {
      return fetches
    },
    next(who, problem) {
      subject = who
      fault = problem
    },
    check() {
      assert(!failure, 'Synthetic provider rejected an invalid request')
      return exchanges
    }
  }
}

// vx-bot/NOTE: Use two distinct local hostnames so the provider never receives
// application cookies. Only the test process controls the simulated login.
export const oidcFixture = async ({
  folder,
  bind,
  origin,
  api,
  logout,
  native,
  mutation = req => req.url.endsWith('/mutations')
}) => {
  const secret = random(),
    client = 'todos-browser'
  const secrets = new Set([secret])
  const server = issuerServer({
    origin,
    client,
    secret,
    secrets,
    logout,
    native
  })
  const issuer = await server.start(bind)
  const file = join(folder, 'accounts.json')
  const writes = []
  let pendingSession
  let lost = false,
    drop = false
  const policy = (role = 'editor') => {
    const members = [
      {
        subject: 'subject-01',
        account: 'alice',
        workspaces: { south: 'editor', ...(role ? { north: role } : {}) }
      },
      { subject: 'subject-02', account: 'bob', workspaces: { north: 'editor' } }
    ]
    const content = {
      origin,
      issuer,
      client_id: client,
      client_secret: secret,
      test_loopback: true,
      ...(native && { native: native.policy(issuer) }),
      members
    }
    writeFileSync(file + '.tmp', JSON.stringify(content), { mode: 0o600 })
    renameSync(file + '.tmp', file)
  }
  policy()
  const forward = (req, res) => {
    // vx-bot/NOTE: Route only the two API prefixes to the isolated Go service. Preserve the
    // browser's Host and Origin for the application's own checks.
    if (!/^\/(auth|api)\//.test(req.url)) return res.writeHead(404).end()
    const upstream = request(
      api + req.url,
      { method: req.method, headers: req.headers },
      response => {
        for (const raw of response.headers['set-cookie'] ?? []) {
          const id = raw.split(';')[0].split('=')[1]
          if (id) secrets.add(id)
        }
        const login = response.headers['exact-login']
        if (login && login.length > 20) secrets.add(login)
        if (drop && mutation(req) && response.statusCode === 200) {
          drop = false
          lost = true
          response.resume()
          res.writeHead(503, {
            'Cache-Control': 'no-store',
            ...(login && { 'Exact-Login': login })
          })
          return res.end()
        }
        res.writeHead(response.statusCode, response.headers)
        if (pendingSession && req.url === '/auth/session') {
          const held = pendingSession
          pendingSession = undefined
          held.resolve({
            status: response.statusCode,
            release: () => {
              if (res.destroyed) response.resume()
              else response.pipe(res)
            }
          })
          return
        }
        response.pipe(res)
      }
    )
    upstream.on('error', () => res.writeHead(502).end())
    if (mutation(req)) {
      let body = ''
      req.on('data', chunk => {
        body += chunk
      })
      req.on('end', () => writes.push(body))
    }
    req.pipe(upstream)
  }
  return {
    ...server,
    issuer,
    file,
    policy,
    writes,
    forward,
    holdNextSession() {
      assert(!pendingSession)
      pendingSession = Promise.withResolvers()
      return pendingSession.promise
    },
    drop() {
      drop = true
    },
    get lost() {
      return lost
    },
    hasSecret(value) {
      native?.checkPublic(value)
      return containsCredential(secrets, value)
    }
  }
}
