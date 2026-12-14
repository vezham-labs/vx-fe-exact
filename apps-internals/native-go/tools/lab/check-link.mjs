import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'

import { host, pin } from '../previews.mjs'
import { proxy } from './apple.mjs'
import { identity, trust } from './identity.mjs'
import { connection } from './link.mjs'
import { reader } from './reader.mjs'

const dir = mkdtempSync(join(tmpdir(), 'vx-check-link-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const hostCert = identity(join(dir, 'server'), '127.0.0.1')
const miniCert = identity(join(dir, 'client'))
trust(join(dir, 'server'), miniCert)
trust(join(dir, 'client'), hostCert)
for (const family of ['iphone', 'android']) {
  const android = family === 'android'
  const build = { family, run: '1', digest: 'a'.repeat(64) }
  const client = {
    protocol: 2,
    bundle: host.id,
    exact: pin,
    target: android ? 'aarch64-linux-android' : 'aarch64-apple-ios-sim',
    ...(android
      ? { apkSHA256: build.digest }
      : { compatibilityId: '1'.repeat(32) })
  }
  const child = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('./server.mjs', import.meta.url)),
      family,
      build.run,
      build.digest
    ],
    {
      env: {
        ...process.env,
        VX_LAB_ADDRESS: '127.0.0.1',
        VX_LAB_TLS: dir + '/server',
        VX_LAB_VERIFY: '1',
        VX_LAB_DROP_REPLY: android ? '1' : '0'
      },
      stdio: ['ignore', 'pipe', 'inherit']
    }
  )
  let link,
    stop,
    repeated = false
  try {
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]()
    const { value } = await lines.next()
    assert(value?.includes('port '), 'Lab did not start')
    const bridge = connection(
      dir + '/client',
      '127.0.0.1',
      Number(stripVTControlCharacters(value).split(' ').at(-1))
    )
    await assert.rejects(
      bridge.control('/begin', {
        build,
        mode: 'verify',
        client: { ...client, exact: 'mismatch' }
      })
    )
    const invite = await bridge.control('/begin', {
      build,
      mode: 'verify',
      client
    })
    await assert.rejects(bridge.control('/advance', { next: 1 }))
    let transport = bridge
    if (android) {
      let lost
      transport = {
        post: async (path, data, headers) => {
          try {
            const response = await bridge.post(path, data, headers)
            if (
              lost &&
              path === '/poll' &&
              JSON.parse(response.payload).revision === 2
            ) {
              assert.equal(headers['vx-revision'], '1')
              assert(Number(headers['vx-counter']) > Number(lost['vx-counter']))
              assert.notEqual(headers['vx-request'], lost['vx-request'])
              repeated = true
              lost = undefined
            }
            return response
          } catch (error) {
            if (
              path === '/poll' &&
              headers['vx-revision'] === '1' &&
              error.code === 'ECONNRESET'
            )
              lost = headers
            throw error
          }
        }
      }
    } else {
      const sample = createServer()
      sample.listen(0, '127.0.0.1')
      await once(sample, 'listening')
      const { port } = sample.address()
      await new Promise(resolve => sample.close(resolve))
      stop = await proxy(bridge, port)
      transport = {
        post: async (path, _, headers) => {
          const res = await fetch('http://127.0.0.1:' + port + path, {
            method: 'POST',
            headers
          })
          return {
            status: res.status,
            payload: await res.text(),
            signature: res.headers.get('vx-signature')
          }
        }
      }
    }
    link = await reader(transport, client, invite)
    const history = []
    for (let i = 1; i <= 4; i++) {
      if (i > 1) await bridge.control('/advance', { next: i - 1 })
      let confirmed
      for (let n = 0; n < 40; n++) {
        await delay(120)
        link.check()
        confirmed = (await bridge.control('/status')).confirmed
        if (confirmed === i) break
      }
      assert.equal(confirmed, i)
      const url = 'http://127.0.0.1:' + link.port
      const manifest = await (await fetch(url + '/')).json()
      for (const card of [
        manifest.plan,
        manifest.module.native,
        manifest.module.receipt
      ]) {
        const bytes = Buffer.from(
          await (await fetch(url + card.url)).arrayBuffer()
        )
        assert.equal(bytes.length, card.bytes)
        assert.equal(
          createHash('sha256').update(bytes).digest('hex'),
          card.sha256
        )
      }
      history.push([manifest.plan.sha256, manifest.module.native.sha256])
    }
    if (android) assert(repeated, 'Expected a dropped reply and a signed retry')
    const [a, b, c, d] = history
    assert.notEqual(a[0], b[0])
    assert.equal(a[1], b[1])
    assert.notEqual(b[1], c[1])
    assert.deepEqual(a, d)
    console.log(
      family,
      'loopback transfers only',
      history.map(row => row.map(x => x.slice(0, 10)))
    )
  } finally {
    try {
      await link?.close()
    } finally {
      stop?.()
      if (child.exitCode === null) {
        child.kill('SIGTERM')
        await once(child, 'exit')
      }
    }
  }
}
