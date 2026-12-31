import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const random = () => randomBytes(32).toString('base64url')
const bind = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
const respond = (res, value) => {
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  })
  res.end(JSON.stringify(value))
}
const post = async req => {
  assert.equal(req.method, 'POST')
  assert.match(
    req.headers['content-type'],
    /^application\/x-www-form-urlencoded/
  )
  let raw = ''
  for await (const chunk of req) raw += chunk
  const params = new URLSearchParams(raw)
  assert.equal(params.size, new Set(params.keys()).size)
  return Object.fromEntries(params)
}

export const nativeIssuer = (origin, secret, clients, product = 'todos') => {
  assert(['todos', 'crm'].includes(product))
  const redirect =
    product === 'crm'
      ? 'app.vezham.crm.exact3.lab:/oauth'
      : 'app.vezham.todos.exact3.connected:/oauth'
  const read = product + '.read'
  const access = read + ' ' + product + '.write'
  const resource = origin + '/api/v1'
  const challenges = new Set(),
    states = new Set(),
    codes = new Map(),
    tokens = new Map()
  const sensitive = new Set([secret])
  const pending = Promise.withResolvers()
  const canceled = Promise.withResolvers()
  const checks = {
    authorized: 0,
    exchanged: 0,
    inspected: 0,
    revoked: 0,
    redirected: 0
  }
  let issuer, error
  const next = { mode: 'ok', subject: 'subject-01', readOnly: false }
  const authorize = (query, res) => {
    const fields = Object.fromEntries(query)
    const { client_id: client, state, code_challenge: challenge } = fields
    assert(clients.includes(client))
    assert.equal(query.size, 8)
    assert.deepEqual(fields, {
      client_id: client,
      response_type: 'code',
      state,
      redirect_uri: redirect,
      scope: access,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource
    })
    for (const [value, set] of [
      [state, states],
      [challenge, challenges]
    ]) {
      assert.match(value, /^[A-Za-z0-9_-]{43}$/)
      assert(!set.has(value))
      set.add(value)
      sensitive.add(value)
    }
    checks.authorized++
    const code = random()
    codes.set(code, { challenge, client, ...next })
    if (next.thenSubject) {
      next.subject = next.thenSubject
      delete next.thenSubject
    }
    sensitive.add(code)
    const url = new URL(redirect)
    url.searchParams.set('state', state)
    url.searchParams.set('code', code)
    url.searchParams.set('iss', issuer)
    if (next.mode === 'cancel') return res.writeHead(400).end()
    if (next.mode === 'path') url.pathname = '/unexpected'
    if (next.mode === 'state') url.searchParams.set('state', random())
    if (next.mode === 'issuer') url.searchParams.set('iss', origin)
    if (next.mode === 'duplicate') url.searchParams.append('code', code)
    if (next.mode === 'fragment') url.hash = 'token'
    res.writeHead(200, { 'Cache-Control': 'no-store' })
    res.end(url.href)
  }
  const exchange = (fields, res) => {
    const { code, code_verifier: verifier } = fields
    const grant = codes.get(code)
    assert(grant && codes.delete(code))
    const { client } = grant
    assert.deepEqual(fields, {
      grant_type: 'authorization_code',
      client_id: client,
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
      resource
    })
    assert.match(verifier, /^[A-Za-z0-9_-]{43}$/)
    sensitive.add(verifier)
    assert(
      createHash('sha256').update(verifier).digest('base64url') ===
        grant.challenge
    )
    checks.exchanged++
    if (grant.mode === 'redirect')
      return res.writeHead(307, { location: issuer + '/unexpected' }).end()
    const token = random()
    sensitive.add(token)
    const now = Math.floor(Date.now() / 1000)
    tokens.set(token, {
      token_type: 'Bearer',
      active: true,
      sub: grant.subject,
      iss: issuer,
      client_id: client,
      aud: resource,
      scope: grant.readOnly ? read : access,
      iat: now,
      exp: now + 300
    })
    respond(res, {
      token_type: grant.mode === 'wrong-type' ? 'Other' : 'Bearer',
      access_token: token,
      ...(grant.mode === 'refresh' ? { refresh_token: random() } : {}),
      expires_in: { short: 2, expired: 0, excessive: 901 }[grant.mode] ?? 300
    })
  }
  const handle = async (req, res) => {
    assert(req.headers.host === new URL(issuer).host)
    assert(!req.headers.cookie)
    const { pathname, searchParams } = new URL(req.url, issuer)
    if (pathname === '/.well-known/openid-configuration')
      return respond(res, {
        issuer,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/keys',
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256']
      })
    if (pathname === '/pending' && next.mode === 'pause') {
      await pending.promise
      return res.writeHead(204).end()
    }
    if (pathname === '/introspect') {
      assert(
        req.headers.authorization ===
          'Basic ' + Buffer.from('todos-api:' + secret).toString('base64')
      )
      const fields = await post(req)
      assert.equal(fields.token_type_hint, 'access_token')
      assert(tokens.has(fields.token))
      checks.inspected++
      if (next.mode === 'unavailable') return res.writeHead(503).end()
      if (next.mode === 'pause') {
        res.once('close', () => canceled.resolve(true))
        pending.resolve()
        return
      }
      return respond(res, tokens.get(fields.token))
    }
    assert(!req.headers.authorization)
    if (pathname === '/authorize') return authorize(searchParams, res)
    if (pathname === '/token') return exchange(await post(req), res)
    if (pathname === '/revoke') {
      const fields = await post(req)
      assert.equal(fields.client_id, tokens.get(fields.token)?.client_id)
      assert.equal(fields.token_type_hint, 'access_token')
      assert(tokens.has(fields.token))
      if (next.mode === 'offline') return res.writeHead(503).end()
      if (next.mode === 'pause') {
        const timeout = delay(1500, false, { ref: false })
        assert(await Promise.race([canceled.promise, timeout]))
      }
      tokens.get(fields.token).active = false
      checks.revoked++
      return res.writeHead(200).end()
    }
    checks.redirected++
    res.writeHead(404).end()
  }
  const serve = (req, res) => {
    handle(req, res).catch(() => {
      error = new Error(
        'Unexpected request to the disposable native login issuer'
      )
      res.destroy()
    })
  }
  return {
    serve,
    next,
    checks,
    attach: url => {
      assert(!issuer && /^http:\/\/127\.0\.0\.1:\d+$/.test(url))
      issuer = url
    },
    latest: client =>
      Array.from(tokens.values()).findLast(
        token => !client || token.client_id === client
      ),
    verify: () => {
      if (error) throw error
      assert.equal(checks.redirected, 0)
    },
    checkPublic: data => {
      for (const value of sensitive)
        assert(!data.includes(value), 'Credential entered public data')
    }
  }
}

const ready = async (child, port) => {
  for (let i = 0; i < 100; i++) {
    assert.equal(child.exitCode, null, 'Go API stopped')
    try {
      const response = await fetch(
        'http://127.0.0.1:' + port + '/auth/session',
        {
          signal: AbortSignal.timeout(1500),
          redirect: 'error'
        }
      )
      await response.body?.cancel()
      assert.equal(response.status, 403)
      return
    } catch (err) {
      if (err.cause?.code !== 'ECONNREFUSED') throw err
      await delay(50)
    }
  }
  throw new Error('Timed out waiting for Go')
}

export const withIssuer = async (dir, test, client = 'todos-apple') => {
  const api = realpathSync(process.env.TODO_API_BIN)
  const probe = createServer()
  const port = await bind(probe)
  const origin = 'http://localhost:' + port
  const secret = random()
  const fixture = nativeIssuer(origin, secret, [client])
  const server = createServer(fixture.serve)
  let child, stopped
  try {
    const issuer = 'http://127.0.0.1:' + (await bind(server))
    fixture.attach(issuer)
    const file = join(dir, 'policy.json')
    writeFileSync(
      file,
      JSON.stringify({
        test_loopback: true,
        origin,
        issuer,
        client_id: 'todos-browser',
        client_secret: random(),
        members: [
          {
            subject: 'subject-01',
            account: 'alice',
            workspaces: { north: 'editor', south: 'reader' }
          },
          {
            subject: 'subject-02',
            account: 'bob',
            workspaces: { north: 'editor' }
          },
          {
            subject: 'subject-03',
            account: 'alba',
            workspaces: { 'design-team': 'editor', north: 'editor' }
          }
        ],
        native: {
          client_id: client,
          resource: origin + '/api/v1',
          introspection_endpoint: issuer + '/introspect',
          introspection_client_id: 'todos-api',
          introspection_secret: secret
        }
      }),
      { flag: 'wx', mode: 0o600 }
    )
    await new Promise(resolve => probe.close(resolve))
    child = spawn(api, [], {
      cwd: dir,
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        TODO_DB: join(dir, 'server.db'),
        TODO_PORT: String(port),
        TODO_OIDC_CONFIG: file
      }
    })
    await once(child, 'spawn')
    stopped = once(child, 'exit')
    await ready(child, port)
    await test({ issuer, origin, client, ...fixture })
    fixture.verify()
  } finally {
    if (child?.pid && child.exitCode === null) child.kill('SIGTERM')
    await stopped
    if (probe.listening) probe.close()
    server.closeAllConnections()
    server.close()
  }
}
