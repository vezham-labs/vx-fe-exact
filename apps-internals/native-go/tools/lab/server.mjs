import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:https'
import { join } from 'node:path'

import { checkout, home, host, pin, products } from '../previews.mjs'
import { privateAddress } from '../transport.mjs'
import { startWorker, toolEnvironment } from '../worker.mjs'
import { checkFolds } from './duo.mjs'
import {
  canVerify,
  checkDuoReport,
  isFamily,
  labEndpoint,
  pinnedKit
} from './jobs.mjs'
import { credentials, forward, ops, readBody } from './link.mjs'
import { fixture } from './source.mjs'

const automatic = process.env.VX_LAB_AUTOMATIC === '1'
const project = automatic ? process.env.VX_LAB_PROJECT : 'todos'
assert(Object.hasOwn(products, project), 'Unknown lab project')
const [
  family = process.env.VX_LAB_FAMILY,
  run = process.env.VX_LAB_RUN,
  digest = process.env.VX_LAB_DIGEST
] = process.argv.slice(2)
assert(isFamily(family))
assert(family !== 'duo' || automatic, 'Duo requires a pinned Nx preview job')
const kit = automatic
  ? pinnedKit(family, process.env.VX_LAB_KITS)
  : { family, run, digest }
const id = automatic ? randomBytes(16).toString('hex') : undefined
const expected = automatic ? { ...kit, project, id } : kit
assert.match(kit.run, /^[0-9]+$/)
assert.match(kit.digest, /^[0-9a-f]{64}$/)
const address = privateAddress(process.env.VX_LAB_ADDRESS)
const { options, check } = credentials(process.env.VX_LAB_TLS)
const verify = process.env.VX_LAB_VERIFY === '1'
if (verify) assert(canVerify(project), 'No verification suite for this project')
const android = family === 'android'
const dropReply = process.env.VX_LAB_DROP_REPLY === '1'
assert(
  !dropReply || (verify && android),
  'Drop a reply only in an Android verification run'
)
let missed,
  recovered = false
const exact = checkout()
const cachedBaker = () => {
  const dir = join(exact, 'target/host-dev/build/exact-js-bake-tool')
  const versions = readdirSync(dir).filter(n => /^[0-9a-f]+$/.test(n))
  assert.equal(versions.length, 1, 'Select one cached tool using VX_LAB_BAKER')
  return join(dir, versions[0], 'out/build_script_build')
}
const baker = realpathSync(process.env.VX_LAB_BAKER || cachedBaker())
assert(
  baker.startsWith(join(exact, 'target') + '/') && lstatSync(baker).isFile()
)
const compiler = {
  baker,
  env: {
    ...toolEnvironment(),
    EXACT: exact,
    EXACT_FEEDBACK: '0',
    EXACT_UPDATE_TRUST: 'development'
  }
}
const dir = join(home, 'dist/lab')
mkdirSync(dir, { recursive: true })
let compiled = false,
  worker,
  invite,
  copy,
  opening = false,
  confirmed = 0,
  phase = 0,
  paired = false
const stop = async () => {
  clearTimeout(expiry)
  server.close()
  server.closeAllConnections()
  await worker?.close()
  copy?.close()
}
const begin = async ({ client, build, mode }) => {
  assert.equal(mode, verify ? 'verify' : 'dev')
  assert.deepEqual(build, expected)
  assert.equal(client.protocol, 2)
  assert.equal(client.bundle, host.id)
  assert.equal(client.exact, pin)
  assert.equal(
    client.target,
    android ? 'aarch64-linux-android' : 'aarch64-apple-ios-sim'
  )
  assert(!client.httpsHost)
  if (automatic && !android) assert.equal(client.labTicket, 1)
  if (android) assert.equal(client.apkSHA256, kit.digest)
  else assert.match(client.compatibilityId, /^[a-f0-9]{32}$/)
  if (verify) copy = fixture(project)
  worker = await startWorker({
    project,
    client,
    compiler,
    source: copy?.source,
    interval: verify ? 0 : 450,
    onInvite: value => {
      invite = value
      paired = false
    },
    log: (event, ...details) => {
      if (event === 'Ready') compiled = true
      if (event === 'Compile failed') compiled = false
      if (event === 'paired') {
        paired = true
        missed = undefined
        recovered = false
      }
      if (event === 'Compile failed') console.error(family, event, ...details)
      else console.log(family, event)
    }
  })
  await worker.update()
  assert(compiled, 'The preview compiler rejected the initial snapshot')
}
// vx-bot/NOTE: Commands have fixed effects. The mini can never supply source, compiler options or a destination.
const route = async (req, res) => {
  check(req.socket)
  assert(
    req.method === 'POST' &&
      !req.headers.origin &&
      !req.headers['transfer-encoding']
  )
  const send = value => res.end(JSON.stringify(value))
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-type', 'application/json')
  const raw = await readBody(req, 8192)
  if (automatic && req.url === '/job')
    return send({ ...expected, mode: verify ? 'verify' : 'dev' })
  if (automatic && req.url === '/failed') {
    assert.deepEqual(JSON.parse(raw), { id })
    console.error('The simulator runner failed. Check its Rex console.')
    process.exitCode = 1
    res.once('finish', () => setImmediate(stop))
    return send({ ok: true })
  }
  if (req.url === '/begin') {
    assert(!worker && !opening)
    opening = true
    try {
      await begin(JSON.parse(raw))
    } finally {
      opening = false
    }
    return send(invite)
  }
  assert(worker && !opening)
  if (ops.includes(req.url)) {
    assert(!raw)
    const answer = await fetch('http://127.0.0.1:' + invite.port + req.url, {
      method: 'POST',
      redirect: 'error',
      headers: forward(req.headers),
      signal: AbortSignal.timeout(5000)
    })
    const body = await answer.text()
    if (answer.ok) {
      res.setHeader('vx-signature', answer.headers.get('vx-signature'))
      if (req.url === '/poll') {
        const revision = Number(req.headers['vx-revision'])
        if (dropReply && revision === 1 && JSON.parse(body).revision === 2) {
          const counter = Number(req.headers['vx-counter'])
          if (!missed) {
            missed = counter
            console.log('Dropping the first response for revision 2')
            res.destroy()
            return
          }
          assert(counter > missed)
          recovered = true
        }
        if (revision > confirmed) {
          confirmed = revision
          console.log(family, 'accepted revision', confirmed)
        }
      }
    }
    res.writeHead(answer.status)
    return res.end(body)
  }
  if (req.url === '/status')
    return send({
      id,
      confirmed,
      paired,
      expired: Date.now() >= invite.expires
    })
  if (req.url === '/advance') {
    const { next } = JSON.parse(raw)
    assert(
      verify && paired && next === phase + 1 && confirmed === next && next <= 3
    )
    copy.advance(next)
    phase = next
    await worker.update()
    assert(compiled, 'The preview compiler rejected this revision')
    return send({ phase })
  }
  if (req.url === '/finish') {
    if (automatic) assert.equal(JSON.parse(raw).id, id)
    if (verify) {
      assert(confirmed === 4 && phase === 3)
      assert(
        !dropReply || recovered,
        'Expected a fresh poll for the lost revision'
      )
      const report = JSON.parse(raw)
      assert.equal(report.family, family)
      if (family === 'duo') checkDuoReport(report)
      assert.equal(report.installedSHA256, kit.digest)
      assert.equal(report.run, kit.run)
      if (project === 'reminders' || project === 'notes') {
        assert.equal(report.project, project)
        assert.deepEqual(
          report.counts,
          project === 'notes'
            ? ['0 notes', 'Live 1 note', 'Live 7 notes', '0 notes']
            : ['0 left', '1 open', '7 open', '0 left']
        )
        assert(report.editor?.saved && report.editor.layouts.length > 0)
        for (const { width, accessibilityTextSize, split } of report.editor
          .layouts) {
          assert(
            Number.isFinite(width) &&
              width > 0 &&
              typeof accessibilityTextSize === 'boolean'
          )
          assert.equal(split, width >= 620 && !accessibilityTextSize)
        }
        if (family === 'duo') checkFolds(report.editor.poses)
      } else if (project === 'field-notes') {
        assert.equal(report.project, project)
        assert.deepEqual(report.counts, ['0', 'Edited 2', 'Edited 7', '0'])
        assert.deepEqual(report.taps, ['1', '2', 'Edited 7', '1'])
      } else {
        assert(
          report.editor?.saved === true &&
            report.editor.cancelled === true &&
            report.editor.blankRejected === true
        )
        assert.equal(
          report.editor.action,
          android ? 'layout' : 'native-confirmation'
        )
        if (family === 'duo') checkFolds(report.editor.poses)
        assert(report.editor.layouts.length > 0)
        for (const { width, accessibilityTextSize, split } of report.editor
          .layouts) {
          assert(
            Number.isFinite(width) &&
              width > 0 &&
              typeof accessibilityTextSize === 'boolean'
          )
          assert.equal(split, width >= 620 && !accessibilityTextSize)
        }
        assert.deepEqual(report.counts, [
          '0 items left',
          '0 items pending',
          '7 items pending',
          '0 items left'
        ])
      }
      assert(
        report.pid > 0 && report.retained === true && report.shutdown === true
      )
      const file = join(
        dir,
        (project === 'todos' ? '' : project + '-') +
          kit.run +
          '-' +
          family +
          '-' +
          Date.now() +
          '.json'
      )
      writeFileSync(
        file,
        JSON.stringify(
          {
            ...report,
            source: copy.versions,
            confirmed,
            exact: pin,
            ...(dropReply ? { recoveredRevision: 2 } : {})
          },
          null,
          2
        ) + '\n',
        { flag: 'wx', mode: 0o600 }
      )
      console.log('Verified', file)
    }
    res.once('finish', () => setImmediate(stop))
    return send({ ok: true })
  }
  res.writeHead(404)
  res.end()
}
const server = createServer(
  {
    ...options,
    requestCert: true,
    headersTimeout: 8000,
    requestTimeout: 15000,
    maxHeaderSize: 4096
  },
  (req, res) => {
    route(req, res).catch(error => {
      console.error(
        'Rejected preview request',
        error.code || error.name,
        error.stack
          ?.split('\n')
          .find(l => l.includes('server.mjs:'))
          ?.trim()
      )
      if (!res.headersSent) res.writeHead(403)
      res.end()
    })
  }
)
server.listen(
  automatic ? labEndpoint(address, process.env.VX_LAB_PORT).port : 0,
  address
)
await once(server, 'listening')
console.log(
  verify ? 'Verify' : 'Live',
  family,
  'port',
  String(server.address().port)
)
if (automatic)
  console.log(
    'Waiting for the paired simulator Mac. Run go-live/standby.mjs there once per lab session.'
  )
const expiry = setTimeout(
  () => {
    process.exitCode = 1
    void stop()
  },
  verify ? 900000 : 3600000
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => void stop())
