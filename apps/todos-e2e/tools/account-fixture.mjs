import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

// vx-bot/NOTE: Each check scans one serialized browser snapshot for any
// literal fixture credential, including tokens embedded in longer URLs.
export const containsCredential = (values, snapshot) =>
  values.size > 0 &&
  new RegExp(Array.from(values, value => RegExp.escape(value)).join('|')).test(
    snapshot
  )

const session = '/auth/session'
const cookie = '__Host-vx-todos='
const attributes = '; Path=/; Secure; HttpOnly; SameSite=Lax'
const random = () => randomBytes(24).toString('base64url')
const json = (res, value) => {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(value))
}

// vx-bot/NOTE: Only this loopback test process chooses the synthetic user.
// No HTTP parameter or client header may select a subject or Go token.
export const accountFixture = lab => {
  let next = 'alice'
  let current
  let fault
  let apiCalls = 0
  let rejected = 0
  const secrets = new Set()
  const writes = []
  const login = res => {
    const { ticket, ttlMs } = lab.issue(next, 'north')
    const id = random()
    const generation = random()
    for (const secret of [id, generation, ticket]) secrets.add(secret)
    current = {
      subject: next,
      id,
      generation,
      ticket,
      until: Date.now() + ttlMs
    }
    res.setHeader('set-cookie', cookie + id + attributes)
  }
  const serve = async (req, res, api, origin, url) => {
    const path = url.pathname
    const headers = req.headers
    if (
      headers.authorization ||
      headers['x-vx-lab'] ||
      headers['sec-fetch-site'] !== 'same-origin' ||
      (headers.origin && headers.origin !== origin) ||
      (req.method === 'POST' && headers.origin !== origin)
    )
      return res.writeHead(403).end()
    const valid =
      current &&
      current.until > Date.now() &&
      headers.cookie?.split(/;\s*/).includes(cookie + current.id)
    const user = valid ? current : undefined
    const generation = user?.generation ?? 'none'
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Exact-Login', generation)
    if (path === session && req.method === 'GET') {
      if (user)
        res.setHeader(
          'Vx-Session-Remaining-Ms',
          String(user.until - Date.now())
        )
      if (fault === 'missing lifetime' || fault === 'invalid lifetime') {
        if (fault === 'missing lifetime')
          res.removeHeader('Vx-Session-Remaining-Ms')
        else res.setHeader('Vx-Session-Remaining-Ms', '900001')
        fault = undefined
      }
      if (fault === 'missing generation' || fault === 'cacheable session') {
        res.removeHeader(
          fault === 'missing generation' ? 'exact-login' : 'cache-control'
        )
        fault = undefined
      }
      return json(res, {
        state: user ? 'signed-in' : 'signed-out',
        subject: user?.subject ?? '',
        error: ''
      })
    }
    if (headers['exact-login'] !== generation) {
      rejected++
      return res.writeHead(409, { 'Exact-Login': 'changed' }).end()
    }
    if (path === '/auth/sign-in' || path === '/auth/sign-out') {
      const entering = path === '/auth/sign-in'
      if (
        req.method !== 'POST' ||
        entering === Boolean(user) ||
        headers['x-exact-account'] !==
          (entering ? 'exactSignIn' : 'exactSignOut')
      )
        return res.writeHead(403).end()
      if (entering) login(res)
      else {
        lab.revoke(user.subject, 401)
        current = undefined
        res.setHeader('set-cookie', cookie + attributes + '; Max-Age=0')
      }
      return json(res, {
        ok: true,
        code: entering ? 'signed_in' : 'signed_out',
        message: '',
        retryable: false
      })
    }
    if (!user) return res.writeHead(401).end()
    if (
      !/^\/api\/v1\/workspaces\/(?:north|south)\/(?:changes|mutations)$/.test(
        path
      )
    )
      return res.writeHead(404).end()
    if (fault === 'changed login') {
      res.setHeader('Exact-Login', 'changed')
      fault = undefined
    }
    if (fault === 'missing role' || fault === 'invalid role') {
      if (fault === 'invalid role') res.setHeader('Vx-Workspace-Role', 'admin')
      fault = undefined
    } else if (req.method === 'GET')
      res.setHeader('Vx-Workspace-Role', 'editor')
    apiCalls++
    if (req.method === 'POST') writes.push(user.subject)
    // vx-bot/NOTE: Reuse the real loopback proxy and Go grant checks with
    // the already selected login, even when a later cookie is different.
    headers.authorization = 'Bearer ' + user.ticket
    headers['x-vx-lab'] = 'todos'
    return lab.serve(req, res, api, origin, url)
  }
  return {
    serve,
    writes,
    failNext(kind) {
      assert.equal(fault, undefined)
      fault = kind
      return () =>
        assert.equal(
          fault,
          undefined,
          'Expected the browser to exercise ' + kind
        )
    },
    get apiCalls() {
      return apiCalls
    },
    get rejected() {
      return rejected
    },
    choose(subject) {
      assert(['alice', 'bob'].includes(subject))
      next = subject
    },
    hasSecret(value) {
      return containsCredential(secrets, value)
    }
  }
}
