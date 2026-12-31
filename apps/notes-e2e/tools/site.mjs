import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, isAbsolute, join, resolve } from 'node:path'

import { webPayload } from '../../../vx/tools/native-kit/web-payload.mjs'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
}

export const loadSite = (
  root = resolve(import.meta.dirname, '../../notes/.output/public')
) => {
  const { files, normalized } = webPayload(root)
  const assets = new Map(
    files
      .filter(({ file }) => types[extname(file)])
      .map(({ file }) => [
        file === '_shell.html' ? '/' : '/' + file,
        { type: types[extname(file)], bytes: readFileSync(join(root, file)) }
      ])
  )

  return { assets, normalized }
}

export const loadRestore = current => {
  const previous = process.env.NOTES_RESTORE_WEB
  assert(
    previous && isAbsolute(previous),
    'Set NOTES_RESTORE_WEB to the previous trusted public directory'
  )
  const restore = loadSite(previous)
  assert.notEqual(
    restore.normalized,
    current.normalized,
    'Supply different Notes clients'
  )
  return restore
}

export const serveNotes = (initial, { cleanUrls = false } = {}) => {
  let assets = initial.assets
  // vx-bot/NOTE: Use one disposable loopback origin. Seed only its empty test page, before loading any app code.
  const site = createServer((req, res) => {
    const path = req.url.split('?')[0]
    const item = assets.get(
      cleanUrls && path === '/_shell' ? '/_shell.html' : path
    )
    if (
      req.method !== 'GET' ||
      req.headers.host !== site.address().address + ':' + site.address().port ||
      (!item && path !== '/seed')
    ) {
      res.writeHead(404)
      return res.end()
    }
    if (cleanUrls && path === '/_shell.html') {
      res.writeHead(301, { Location: '/_shell', 'Cache-Control': 'no-store' })
      return res.end()
    }
    res.writeHead(200, {
      'Content-Type': item?.type ?? types['.html'],
      'Cache-Control': 'no-store'
    })
    res.end(item?.bytes ?? '<!doctype html><title>Seed notes</title>')
  })

  return {
    site,
    select: next => {
      assets = next.assets
    }
  }
}

export const stored = replacement =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('app.vezham.notes', 1)
    request.onerror = () => reject(request.error)
    request.onupgradeneeded = () => request.transaction.abort()
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(
        'notebooks',
        replacement ? 'readwrite' : 'readonly'
      )
      const store = tx.objectStore('notebooks')
      if (replacement) store.put(replacement, 'personal')
      const note = store.get('personal')
      tx.oncomplete = () => {
        db.close()
        resolve(note.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
