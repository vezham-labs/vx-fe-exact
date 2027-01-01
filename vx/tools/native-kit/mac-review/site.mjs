import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

// vx-bot/NOTE: Snapshot one real React build on loopback. Never serve the workspace or the transfer directory.
export const serve = async (site, extra = [], port = 0) => {
  const files = new Map([['/', join(site, '_shell.html')], ...extra])
  for (const item of readdirSync(site, {
    recursive: true,
    withFileTypes: true
  })) {
    if (
      !item.isFile() ||
      item.name.startsWith('.') ||
      item.name.endsWith('.map')
    )
      continue
    const file = join(item.parentPath, item.name)
    files.set(file.slice(site.length), file)
  }
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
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
