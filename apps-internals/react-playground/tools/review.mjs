import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

// vx-bot/NOTE: Serve the two real static builds together only on loopback.
// Snapshot the files so a later build cannot change an active comparison.
const root = join(import.meta.dirname, '..')
const site = join(root, '.output/public')
const files = new Map([
  ['/', join(site, '_shell.html')],
  ['/review', join(import.meta.dirname, 'review.html')],
  ['/native', join(root, '../../dist/native-playground/index.html')]
])
for (const item of readdirSync(site, {
  recursive: true,
  withFileTypes: true
})) {
  if (!item.isFile()) continue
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
  if (!asset || !['GET', 'HEAD'].includes(req.method)) {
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
const test = process.argv.includes('--check')
server.listen(test ? 0 : 8099, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/review'
if (test) {
  try {
    const { compare } = await import('./compare.mjs')
    await compare(url)
  } finally {
    server.close()
  }
} else console.log('Open', url)
