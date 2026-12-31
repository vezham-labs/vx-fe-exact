import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const route = '/__vx/todos/session'
const profiles = new Set(['alice/north', 'alice/south', 'bob/north'])
const digest = ticket => createHash('sha256').update(ticket).digest('hex')
const read = async request => {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 8192) throw new Error('Oversize test request')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString()
}

// vx-bot/NOTE: Only the local test runner creates this broker. No external identity or API is accepted.
export const workspaceFixture = folder => {
  const file = join(folder, 'workspace-access.json')
  const leases = new Map()
  const operations = []
  let ttlMs = 300000
  let dropped = false
  let corruptPage = false
  let offline = false
  let offlineWrites = 0
  let lostReplies = 0
  const write = () => {
    const grants = []
    for (const [sha256, lease] of leases) {
      if (lease.until <= Date.now()) leases.delete(sha256)
      else
        grants.push({
          sha256,
          account: lease.account,
          expires_at_ms: lease.until,
          workspaces: lease.roles
        })
    }
    writeFileSync(file + '.tmp', JSON.stringify(grants), { mode: 0o600 })
    renameSync(file + '.tmp', file)
  }
  write()
  const issue = (accountId, workspaceId) => {
    assert(profiles.has(accountId + '/' + workspaceId))
    const ticket = randomBytes(32).toString('hex')
    leases.set(digest(ticket), {
      account: accountId,
      roles: { [workspaceId]: 'editor' },
      until: Date.now() + ttlMs
    })
    write()
    return { ticket, accountId, workspaceId, ttlMs }
  }
  const login = async (req, res) => {
    if (req.headers.authorization || leases.size >= 32)
      return res.writeHead(403).end()
    const { accountId, workspaceId } = JSON.parse(await read(req))
    if (
      typeof accountId !== 'string' ||
      typeof workspaceId !== 'string' ||
      !profiles.has(accountId + '/' + workspaceId)
    )
      return res.writeHead(403).end()
    res.writeHead(200, {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    })
    res.end(JSON.stringify(issue(accountId, workspaceId)))
  }
  const serve = async (req, res, api, origin, url) => {
    const path = url.pathname
    if (
      req.headers['x-vx-lab'] !== 'todos' ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.method === 'POST' &&
        req.headers['content-type']?.split(';')[0] !== 'application/json')
    )
      return res.writeHead(403).end()
    if (offline) {
      if (req.method === 'POST' && path.endsWith('/mutations')) offlineWrites++
      return res.writeHead(503).end()
    }
    if (req.method === 'POST' && path === route) {
      write()
      return login(req, res)
    }
    const authorization = req.headers.authorization ?? ''
    if (!/^Bearer [0-9a-f]{64}$/.test(authorization))
      return res.writeHead(401).end()
    const key = digest(authorization.slice(7))
    if (req.method === 'POST' && path === route + '/end') {
      leases.delete(key)
      write()
      return res.writeHead(204).end()
    }
    const target =
      /^\/api\/v1\/workspaces\/(north|south)\/(mutations|changes)$/.exec(path)
    const mutation = target?.[2] === 'mutations'
    if (!target || req.method !== (mutation ? 'POST' : 'GET'))
      return res.writeHead(404).end()
    const denied = () => {
      const lease = leases.get(key)
      if (!lease) return 401
      if (lease.until <= Date.now()) {
        write()
        return 401
      }
      const role = lease.roles[target[1]]
      if (!role || (mutation && role !== 'editor')) return 403
    }
    // vx-bot/NOTE: A slow upload can outlive the grant. Publish the access file only after reading the body.
    const body = mutation ? await read(req) : undefined
    const refusal = denied()
    if (refusal) return res.writeHead(refusal).end()
    write()
    if (body) operations.push(JSON.parse(body).operation_id)
    const result = await fetch(api + path + url.search, {
      method: req.method,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization, 'content-type': 'application/json' }
    })
    if (!result.ok && result.status !== 409) {
      await result.body?.cancel()
      return res.writeHead(result.status).end()
    }
    const payload = await result.text()
    // vx-bot/NOTE: Both successful and conflict replies can include private rows.
    const revoked = denied()
    if (revoked) return res.writeHead(revoked).end()
    if (result.status === 409)
      return res
        .writeHead(409, { 'content-type': 'application/json' })
        .end(payload)
    if (corruptPage && !mutation && url.searchParams.get('after') === '0') {
      corruptPage = false
      return res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ ...JSON.parse(payload), cursor: -1 }))
    }
    if (dropped && mutation) {
      dropped = false
      lostReplies++
      return res.writeHead(503).end()
    }
    res.writeHead(result.status, {
      'content-type': result.headers.get('content-type') ?? 'application/json'
    })
    res.end(payload)
  }
  return {
    file,
    issue,
    serve,
    operations,
    get offlineWrites() {
      return offlineWrites
    },
    get lostReplies() {
      return lostReplies
    },
    invalidateNextFirstPage: () => {
      assert(!corruptPage)
      corruptPage = true
      return () =>
        assert(!corruptPage, 'Expected the invalid first page to be served')
    },
    dropNext: () => {
      dropped = true
    },
    online: value => {
      offline = !value
    },
    lifetime: value => {
      assert(Number.isSafeInteger(value) && value > 0 && value <= 900000)
      ttlMs = value
    },
    revoke: (account, status) => {
      assert([401, 403].includes(status))
      let changed = false
      for (const [key, lease] of leases) {
        if (lease.account !== account) continue
        changed = true
        if (status === 401) leases.delete(key)
        else lease.roles = {}
      }
      assert(changed, 'Expected a matching local session')
      write()
    }
  }
}
