import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { setTimeout as wait } from 'node:timers/promises'

import { workspaceFixture } from '../../../../vx/tools/native-kit/workspace-fixture.mjs'

const listen = async (server, port = 0) => {
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}
export const startLab = async (
  folder,
  web,
  react,
  signed = false,
  { brokerPort = 0 } = {}
) => {
  const accounts = signed ? workspaceFixture(folder) : undefined
  const binary = realpathSync(process.env.TODO_API_BIN)
  const reservation = createServer()
  const api = await listen(reservation)
  const port = String(reservation.address().port)
  await new Promise(resolve => reservation.close(resolve))
  const child = spawn(binary, [], {
    cwd: folder,
    env: {
      PATH: process.env.PATH,
      TODO_PORT: port,
      TODO_DB: join(folder, 'go.sqlite'),
      ...(accounts ? { TODO_ACCESS_FILE: accounts.file } : {})
    },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  const exit = once(child, 'exit')
  const feed = async () => {
    const reply = await fetch(api + '/api/changes?after=0', {
      signal: AbortSignal.timeout(4000)
    })
    if (reply.status !== 200) throw new Error('Go change feed unavailable')
    return reply.json()
  }
  const ready = async () => {
    if (!accounts) return (await feed()).cursor === 0
    const denied = await fetch(
      api + '/api/v1/workspaces/north/changes?after=0',
      { signal: AbortSignal.timeout(4000) }
    )
    await denied.body?.cancel()
    return denied.status === 401
  }
  const site = createServer((req, res) =>
    serve(req, res).catch(() => res.destroy())
  )
  const stop = async () => {
    site.closeAllConnections()
    if (site.listening) await new Promise(resolve => site.close(resolve))
    if (child.exitCode === null) child.kill()
    await exit
  }
  const network = {
    lost: 0,
    offline: false,
    drop: false,
    operations: [],
    pulls: []
  }
  let origin
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.ttf': 'font/ttf',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
    '.json': 'application/json'
  }
  const serve = async (req, res) => {
    const url = new URL(req.url, origin)
    const path = url.pathname
    res.setHeader('Cache-Control', 'no-store')
    if (
      url.origin !== origin ||
      req.headers.host !== url.host ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      res.writeHead(403).end()
      return
    }
    if (accounts && (path.startsWith('/api/') || path.startsWith('/__vx/'))) {
      await accounts.serve(req, res, api, origin, url)
      if (path.endsWith('/changes') && res.statusCode === 200) {
        network.pulls.push(url.searchParams.get('after'))
        if (!network.afterProof) return
        const action = network.afterProof
        network.afterProof = undefined
        action(accounts)
      }
      return
    }
    const write = path === '/api/mutations' && req.method === 'POST'
    if (write || (path === '/api/changes' && req.method === 'GET')) {
      if (network.offline) {
        res.writeHead(503).end()
        return
      }
      const parts = []
      for await (const chunk of req) parts.push(chunk)
      const body = write ? Buffer.concat(parts).toString() : undefined
      if (write) network.operations.push(JSON.parse(body))
      const reply = await fetch(api + path + url.search, {
        method: req.method,
        body,
        headers: write ? { 'content-type': 'application/json' } : {},
        signal: AbortSignal.timeout(4000)
      })
      if (write && reply.status === 200 && network.drop) {
        await reply.body?.cancel()
        network.drop = false
        network.lost++
        res.writeHead(503).end()
      } else {
        // vx-bot/NOTE: Preserve the Go status and raw body, including the remote row on a 409.
        res.writeHead(reply.status, { 'content-type': 'application/json' })
        if (reply.body) await pipeline(reply.body, res)
        else res.end()
      }
      return
    }
    if (path === '/empty') {
      res
        .writeHead(200, { 'content-type': 'text/html' })
        .end('<title>Storage transfer</title>')
      return
    }
    if (path === '/connected-assets.json') {
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(
          JSON.stringify(
            readdirSync(join(react, 'assets')).map(x => '/assets/' + x)
          )
        )
      return
    }
    const file =
      path === '/' || path === '/reference'
        ? 'index.html'
        : /^\/connected\/?$/.test(path)
          ? '_shell.html'
          : path.slice(1)
    if (
      req.method !== 'GET' ||
      !/^[a-zA-Z0-9_./-]+$/.test(file) ||
      file.includes('..')
    ) {
      res.writeHead(404).end()
      return
    }
    for (const root of [web, react]) {
      try {
        const type = types[extname(file)]
        if (!type) break
        const data = readFileSync(join(root, file))
        res.writeHead(200, { 'content-type': type }).end(data)
        return
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    res.writeHead(404).end()
  }
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      assert(child.exitCode === null, 'Go fixture stopped')
      if (await ready().catch(() => false)) break
      await wait(100)
    }
    assert(await ready(), 'Go access mode mismatch')
    origin = await listen(site, brokerPort)
    return {
      origin,
      port: String(site.address().port),
      feed,
      stop,
      network,
      accounts
    }
  } catch (error) {
    await stop()
    throw error
  }
}
