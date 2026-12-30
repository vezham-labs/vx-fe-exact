import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { identity, trust } from './lab/identity.mjs'
import { labFamilies, validateJob } from './lab/jobs.mjs'
import { connection } from './lab/link.mjs'
import { reader } from './lab/reader.mjs'
import { home, host, pin } from './previews.mjs'
import { toolEnvironment } from './worker.mjs'

const root = mkdtempSync(join(tmpdir(), 'vx-launch-'))
const address = '127.0.0.1',
  tls = join(root, 'tls'),
  mini = join(root, 'mini'),
  kits = join(root, 'kits.json')
try {
  const serverCert = identity(tls, address)
  const miniCert = identity(mini)
  trust(tls, miniCert)
  trust(mini, serverCert)
  for (const family of labFamilies) {
    const project = family === 'ipad' ? 'inventory' : 'todos'
    const kit = { run: '91', digest: 'a'.repeat(64) }
    writeFileSync(kits, JSON.stringify({ [family]: kit }))
    const sample = createServer()
    sample.listen(0, address)
    await once(sample, 'listening')
    const port = sample.address().port
    await new Promise(resolve => sample.close(resolve))
    const nx = project === 'todos' ? 'todos-native' : 'native-go'
    const child = spawn(
      'pnpm',
      ['nx', 'run', nx + ':exact2-preview:' + family, '--output-style=stream'],
      {
        detached: true,
        cwd: resolve(home, '../..'),
        env: {
          ...toolEnvironment(),
          NX_DAEMON: 'false',
          NX_NO_CLOUD: 'true',
          VX_LAB_KITS: kits,
          VX_LAB_PORT: String(port),
          VX_LAB_TLS: tls,
          VX_LAB_ADDRESS: address
        },
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    const exited = once(child, 'exit')
    const stop = () => {
      if (child.exitCode === null && !child.signalCode)
        process.kill(-child.pid, 'SIGTERM')
    }
    const timer = setTimeout(stop, 120000)
    let link
    try {
      let log = ''
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', b => {
          log += b
        })
      const bridge = connection(mini, address, port)
      let job
      for (let i = 0; i < 300 && !job; i++) {
        assert(child.exitCode === null, 'Nx exited early ' + log.slice(-500))
        try {
          job = await bridge.control('/job')
        } catch (e) {
          if (e.code !== 'ECONNREFUSED') throw e
        }
        if (!job) await delay(200)
      }
      assert(job, 'Nx did not start')
      validateJob(job, kits)
      assert.equal(job.project, project)
      assert.equal(job.family, family)
      const { mode, ...build } = job
      const client = {
        protocol: 2,
        bundle: host.id,
        exact: pin,
        ...(family === 'android'
          ? { target: 'aarch64-linux-android', apkSHA256: kit.digest }
          : {
              target: 'aarch64-apple-ios-sim',
              compatibilityId: 'a'.repeat(32),
              labTicket: 1
            })
      }
      await assert.rejects(
        bridge.control('/begin', {
          mode,
          build: { ...build, id: '0'.repeat(32) },
          client
        })
      )
      const invite = await bridge.control('/begin', { mode, build, client })
      assert.equal(invite.project, project)
      link = await reader(bridge, client, invite)
      for (let i = 0; i < 40; i++) {
        link.check()
        if ((await bridge.control('/status')).confirmed === 1) break
        await delay(125)
      }
      assert.equal((await bridge.control('/status')).confirmed, 1)
      await link.close()
      link = undefined
      await bridge.control('/finish', { id: job.id })
      const [code] = await exited
      assert.equal(code, 0)
      assert(!log.includes(invite.code))
      console.log(
        'Loopback only',
        family,
        project,
        'paired, applied and closed'
      )
    } finally {
      clearTimeout(timer)
      await link?.close().catch(() => undefined)
      stop()
      await exited
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
