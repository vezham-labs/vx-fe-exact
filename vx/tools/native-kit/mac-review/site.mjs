import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, relative, sep } from 'node:path'

// vx-bot/NOTE: Snapshot one real React build on loopback. Never serve the workspace or the transfer directory.
export const serve = async (site, extra = [], port = 0) => {
  const files = new Map(extra)
  for (const item of readdirSync(site, {
    recursive: true,
    withFileTypes: true
  })) {
    if (!item.isFile() || item.name.endsWith('.map')) continue
    const file = join(item.parentPath, item.name)
    const parts = relative(site, file).split(sep)
    if (parts.some(part => part.startsWith('.'))) continue
    const route = '/' + parts.join('/')
    assert(!files.has(route), 'Duplicate review path ' + route)
    files.set(route, file)
  }
  const shell = files.get('/_shell.html')
  assert(shell && !files.has('/'), 'Expected one regular React shell')
  files.set('/', shell)
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json'
  }
  const assets = new Map(
    [...files].map(([path, file]) => [
      path,
      {
        bytes: readFileSync(file),
        type: types[extname(file)] ?? 'application/octet-stream'
      }
    ])
  )
  const server = createServer((req, res) => {
    const asset = assets.get(req.url.split('?')[0])
    if (
      req.headers.host !== '127.0.0.1:' + server.address().port ||
      !asset ||
      !['GET', 'HEAD'].includes(req.method)
    ) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': asset.type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    })
    res.end(asset.bytes)
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' }
}
