import assert from 'node:assert/strict'
import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:https'

import { labEndpoint } from '../lab/jobs.mjs'
import { credentials, readBody } from '../lab/link.mjs'
import { androidClient, iosClient } from '../pairing.mjs'
import { packetFor, registered, updates, verifyRow } from './android-probe.mjs'
import { verifyAppleObservation } from './ios-probe.mjs'
import { macCatalog } from './projects.mjs'
import { mobileSources, pilotSources } from './source.mjs'
import { paired } from './transport.mjs'

export const mobileStep = (target, edit) => {
  if (edit === 'registered') {
    assert(registered)
    const catalog = macCatalog()
    assert(catalog.keys.includes(registered), 'Unregistered mobile project')
    return {
      project: registered,
      files: mobileSources(target, registered, catalog)
    }
  }
  assert(updates.includes(edit))
  return {
    project: edit === 'notes' ? 'notes' : 'todos',
    files: pilotSources(target)[edit]
  }
}

// vx-bot/NOTE: The local compiler check and the mini use the same admission,
// authenticated loopback transfer and packet limits. Only the mini observes UI.
export const pairedPacket = (data, status, client, edit) =>
  paired(
    data.project,
    data,
    async generation => packetFor(generation, status, client.target),
    client,
    edit === 'registered'
      ? {
          allowsMobile: key => {
            assert(key === registered)
            macCatalog().read(key)
            return true
          }
        }
      : undefined
  )

// vx-bot/NOTE: Only this fixed test sequence crosses the pinned lab link.
// The paired worker stays on loopback. The mini cannot select files, commands or compiler arguments.
export const liveSequence = (
  receipt,
  compile,
  client = androidClient,
  family
) => {
  assert(client === androidClient || client === iosClient)
  const ios = client === iosClient
  if (ios) assert(['iphone', 'ipad', 'duo'].includes(family))
  assert.match(receipt, /^[a-f0-9]{64}$/)
  const rows = [],
    digests = ['']
  const builds = {}
  return async input => {
    const n = rows.length
    assert(n <= updates.length)
    assert.equal(input.receipt, receipt)
    if (ios) verifyAppleObservation(input.row, n, family, rows[0])
    else
      assert.equal(
        input.shutdown,
        n === updates.length ? true : undefined,
        'Require Android shutdown confirmation only on the final observation'
      )
    const status = verifyRow(input.row, n, rows.at(-1)?.status, digests[n])
    if (n === updates.length) {
      rows.push(input.row)
      return {
        complete: true,
        report: {
          kind: ios ? 'native-go-exact3-ios' : 'native-go-exact3-android',
          receipt,
          ...(ios ? {} : { shutdown: true }),
          rows
        }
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
    const packet = await pairedPacket(data, status, client, edit)
    builds[edit] = hashes
    rows.push(input.row)
    digests.push(packet.digest)
    return { complete: false, data, digest: packet.digest }
  }
}

export const serveAndroid = (env, compile) =>
  serveMobile(
    env,
    compile,
    androidClient,
    env.VX_ANDROID_RECEIPT_SHA256,
    env.VX_ANDROID_REPORT
  )

export const serveIos = (env, compile) =>
  serveMobile(
    env,
    compile,
    iosClient,
    env.VX_IOS_RECEIPT_SHA256,
    env.VX_IOS_REPORT,
    env.VX_LAB_FAMILY
  )

const serveMobile = async (env, compile, client, receipt, file, family) => {
  const { address, port } = labEndpoint(env.VX_LAB_ADDRESS, env.VX_LAB_PORT)
  const { options, check } = credentials(env.VX_LAB_TLS)
  const next = liveSequence(receipt, compile, client, family)
  assert(file)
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
          writeFileSync(file, JSON.stringify(report) + '\n', {
            flag: 'wx',
            mode: 0o600
          })
          complete = true
        }
        console.log(
          'Verified',
          family || 'Android',
          'generation',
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
          'Refused mobile preview step',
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
  console.log(
    'Waiting for one verified',
    family || 'Android emulator',
    'on port',
    port
  )
  const timer = setTimeout(
    () => {
      server.close()
      server.closeAllConnections()
    },
    20 * 60 * 1000
  )
  try {
    await once(server, 'close')
    assert(complete, 'Mobile lab timed out')
  } finally {
    clearTimeout(timer)
  }
}
