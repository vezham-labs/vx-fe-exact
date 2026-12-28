import assert from 'node:assert/strict'
import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:https'

import { labEndpoint } from '../lab/jobs.mjs'
import { credentials, readBody } from '../lab/link.mjs'
import { androidClient } from '../pairing.mjs'
import { packetFor, updates, verifyRow } from './android-probe.mjs'
import { paired } from './transport.mjs'

// vx-bot/NOTE: Only this fixed test sequence crosses the pinned lab link.
// The paired worker stays on loopback. The mini cannot select files, commands or compiler arguments.
export const liveSequence = (receipt, compile) => {
  assert.match(receipt, /^[a-f0-9]{64}$/)
  const rows = [],
    digests = ['']
  const builds = {}
  return async input => {
    const n = rows.length
    assert(n <= updates.length)
    assert.equal(input.receipt, receipt)
    const status = verifyRow(input.row, n, rows.at(-1)?.status, digests[n])
    if (n === updates.length) {
      rows.push(input.row)
      return {
        complete: true,
        report: { kind: 'native-go-exact3-android', receipt, rows }
      }
    }
    const edit = updates[n]
    const data = compile(edit, n)
    const hashes = { plan: data.plan, ibc: data.ibc }
    if (builds[edit])
      assert.deepEqual(
        hashes,
        builds[edit],
        'Repeat compilation changed the pilot'
      )
    if (edit === 'contract') {
      assert.notEqual(builds.todos.plan, data.plan)
      assert.equal(builds.todos.ibc, data.ibc)
    }
    if (edit === 'logic') assert.notEqual(builds.contract.ibc, data.ibc)
    const packet = await paired(
      data.project,
      data,
      async generation => packetFor(generation, status),
      androidClient
    )
    builds[edit] = hashes
    rows.push(input.row)
    digests.push(packet.digest)
    return { complete: false, data, digest: packet.digest }
  }
}

export const serveAndroid = async (env, compile) => {
  const { address, port } = labEndpoint(env.VX_LAB_ADDRESS, env.VX_LAB_PORT)
  const { options, check } = credentials(env.VX_LAB_TLS)
  const next = liveSequence(env.VX_ANDROID_RECEIPT_SHA256, compile)
  assert(env.VX_ANDROID_REPORT)
  let busy = false,
    complete = false
  const server = createServer(
    { ...options, requestCert: true },
    async (req, res) => {
      if (busy || complete) {
        res.writeHead(409).end()
        return
      }
      busy = true
      try {
        check(req.socket)
        assert.equal(req.method, 'POST')
        assert.equal(req.url, '/advance')
        const input = JSON.parse(await readBody(req, 8192))
        const { report, ...response } = await next(input)
        if (report) {
          writeFileSync(env.VX_ANDROID_REPORT, JSON.stringify(report) + '\n', {
            flag: 'wx',
            mode: 0o600
          })
          complete = true
        }
        console.log(
          'Verified Android generation',
          input.row.status.generation,
          input.row.status.project
        )
        res
          .writeHead(200, {
            'content-type': 'application/json',
            'cache-control': 'no-store',
            connection: 'close'
          })
          .end(JSON.stringify(response))
        if (complete) server.close()
      } catch (error) {
        console.error(
          'Refused Android preview step',
          error.message.slice(0, 160)
        )
        res.writeHead(400).end()
      } finally {
        busy = false
      }
    }
  )
  server.listen(port, address)
  await once(server, 'listening')
  console.log('Waiting for one verified Android emulator on port', port)
  const timer = setTimeout(
    () => {
      server.close()
      server.closeAllConnections()
    },
    20 * 60 * 1000
  )
  try {
    await once(server, 'close')
    assert(complete, 'Android lab timed out')
  } finally {
    clearTimeout(timer)
  }
}
