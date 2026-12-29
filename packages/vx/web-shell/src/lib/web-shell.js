import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const hash = data => createHash('sha256').update(data)
const assets = /^[\w.-]+\.(?:css|js|woff2|ttf)$/

// vx-bot/NOTE: Only static build inputs can enter the home cache. The
// connected Todos workspace has a separate local service and worker.
export const homeShell =
  product =>
  ({ options }) => {
    if (options.dev) return
    const root = options.output.publicDir
    const bytes = path => {
      const file = join(root, path)
      assert(lstatSync(file).isFile(), 'Expected a static asset at ' + path)
      return readFileSync(file)
    }
    const manifest = JSON.parse(bytes('manifest.webmanifest').toString())
    assert(['todos', 'notes'].includes(product))
    assert.equal(manifest.id, 'vezham-' + product)
    const runtime = readFileSync(
      new URL('./web-worker.js', import.meta.url),
      'utf8'
    )
    const paths = [
      'manifest.webmanifest',
      'browserconfig.xml',
      'safari-pinned-tab.svg',
      'favicon-light.png',
      'favicon-dark.png',
      ...readdirSync(join(root, 'icons'))
        .filter(name => /^icon-(?:square-)?\d+x\d+\.png$/.test(name))
        .map(name => 'icons/' + name),
      ...readdirSync(join(root, 'assets'))
        .filter(name => assets.test(name))
        .map(name => 'assets/' + name)
    ]
    assert(paths.some(p => p.startsWith('assets/index-') && p.endsWith('.js')))
    const files = Object.fromEntries(
      paths
        .sort()
        .map(path => [
          '/' + path,
          'sha256-' + hash(bytes(path)).digest('base64')
        ])
    )
    const prefix = 'vx-home-' + product + '-'
    const homes = [
      '/',
      manifest.start_url,
      ...manifest.shortcuts.map(item => item.url)
    ]
    for (const home of homes)
      assert(/^\/(?:\?[^#]*)?$/.test(home), 'Expected a home shortcut')
    const cacheName =
      prefix + hash(JSON.stringify({ files, homes, runtime })).digest('hex')
    const config = JSON.stringify({
      prefix,
      cacheName,
      files,
      homes,
      version: encodeURIComponent(manifest.version),
      title: manifest.name
    })
    writeFileSync(
      join(root, 'home-offline.js'),
      'globalThis.vxHome = ' + config + '\n' + runtime
    )
  }
