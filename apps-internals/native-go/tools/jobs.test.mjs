import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

import { controls } from './lab/android.mjs'
import {
  checkCapacity,
  checkProcessCapacity,
  labEndpoint,
  validateJob
} from './lab/jobs.mjs'
import { reader } from './lab/reader.mjs'
import { stageTicket } from './lab/ticket.mjs'
import { listen } from './pairing.mjs'
import { hash } from './previews.mjs'

test('a standby runner only accepts an approved family, binary digest, project and mode', t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-job-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'kits.json')
  const kit = { run: '47', digest: '1'.repeat(64) }
  writeFileSync(file, JSON.stringify({ ipad: kit }))
  const job = {
    ...kit,
    family: 'ipad',
    mode: 'dev',
    project: 'sales-desk',
    id: 'c'.repeat(32)
  }
  assert.deepEqual(validateJob(job, file), job)
  validateJob({ ...job, mode: 'verify', project: 'reminders' }, file)
  const generated = { ...job, mode: 'verify', project: 'field-notes' }
  assert.deepEqual(validateJob(generated, file), generated)
  assert.throws(() =>
    validateJob({ ...generated, project: 'field-notes-copy' }, file)
  )
  for (const override of [
    { command: 'test' },
    { family: 'phone' },
    { family: 'iphone' },
    { project: '../ops' },
    { mode: 'verify' },
    { id: 'invalid' },
    { digest: 'a'.repeat(64) },
    { run: '4711' }
  ]) {
    assert.throws(() => validateJob({ ...job, ...override }, file))
  }
  assert.equal(labEndpoint('192.168.2.4').port, 48781)
  for (const ip of ['0.0.0.0', '8.8.8.8', '172.32.0.1', 'not an address'])
    assert.throws(() => labEndpoint(ip))
})

test('automatic pairing stores a single private ticket outside the app bundle, then cleans it up', t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-ticket-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'tmp')
  mkdirSync(dir)
  const id = '2'.repeat(32),
    port = 30900,
    project = 'orders'
  const invite = {
    project,
    port,
    id,
    expires: Date.now() + 60000,
    invitation: 'vxnativego://pair/orders?port=30900&id=' + id,
    code: [project, port, id, 'c'.repeat(64)].join('.')
  }
  assert.throws(() => stageTicket(root, invite, 'other'))
  assert.throws(() => stageTicket(root, { ...invite, expires: 0 }, project))
  assert.throws(() => stageTicket(root, { ...invite, code: 'bad' }, project))
  assert.deepEqual(readdirSync(dir), [])
  const ticket = stageTicket(root, invite, project)
  const path = join(dir, 'vx-go-' + ticket.id)
  assert.equal(readFileSync(path, 'utf8'), invite.code)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert(!JSON.stringify(ticket).includes(invite.code))
  ticket.clear()
  assert(!existsSync(path))
})

test('Android developer controls keep the last valid payload until resume and report failed builds', async t => {
  const client = { protocol: 2, bundle: 'app.vezham.native.go' }
  let invite
  const endpoint = await listen({
    project: 'inventory',
    client,
    onInvite: v => {
      invite = v
    }
  })
  const post = async (path, _, headers) => {
    const response = await fetch('http://127.0.0.1:' + invite.port + path, {
      method: 'POST',
      headers
    })
    return {
      status: response.status,
      payload: await response.text(),
      signature: response.headers.get('vx-signature')
    }
  }
  const plan = Buffer.from('first')
  const receipt = {
    appId: client.bundle,
    abi: 1,
    version: 1,
    grants: '',
    backendOrigin: null,
    surfaces: {},
    androidPermissions: [],
    grantSources: [],
    rustSources: []
  }
  receipt.plan = receipt.module = { sha256: hash(plan), bytes: plan.length }
  const payload = {
    receipt: Buffer.from(JSON.stringify(receipt)).toString('base64'),
    plan: plan.toString('base64'),
    module: plan.toString('base64')
  }
  endpoint.publish(payload)
  const link = await reader({ post }, client, invite).catch(async error => {
    await endpoint.close()
    throw error
  })
  const input = new PassThrough(),
    actions = [],
    log = []
  const menu = controls(
    link,
    action => actions.push(action),
    input,
    line => log.push(line)
  )
  t.after(async () => {
    menu.close()
    try {
      await link.close()
    } finally {
      await endpoint.close()
    }
  })
  const command = async c => {
    input.write(c + '\n')
    return menu.next()
  }
  const wait = async fn => {
    for (let i = 0; i < 100; i++) {
      link.check()
      if (fn()) return
      await delay(50)
    }
    assert.fail('reader did not advance')
  }
  await command('p')
  assert(link.status().paused)
  endpoint.publish(payload)
  endpoint.failed()
  await wait(() => link.status().compileFailure)
  assert.equal(link.status().revision, 1)
  const failed = await fetch('http://127.0.0.1:' + link.port + '/')
  assert.equal(failed.status, 500)
  assert.equal((await failed.json()).status, 'failed')
  await command('r')
  assert.deepEqual(actions, [])
  await command('p')
  endpoint.publish(payload)
  await wait(() => link.status().revision === 3)
  await command('h')
  await command('r')
  await command('l')
  assert.deepEqual(actions, ['home', 'reload'])
  assert(log.some(text => text.includes('Refresh paused')))
  assert.equal(await command('q'), 'quit')
})

test('lab process limits protect the cleanup path even when memory is available', () => {
  const run = (
    family,
    own,
    other = 0,
    soft = '1333',
    user = '1333',
    system = '2000'
  ) => {
    const readings = {
      'kern.maxproc': system,
      'kern.maxprocperuid': user,
      'ulimit -u': soft,
      'ruid=': '  501\n'.repeat(own) + '  0\n'.repeat(other)
    }
    return checkProcessCapacity(family, (...args) => readings[args.at(-1)], 501)
  }
  for (const family of ['iphone', 'ipad', 'duo']) {
    assert.throws(() => run(family, 1188), /145 free/)
    assert.equal(run(family, 1013), 320)
    assert.throws(() => run(family, 1000, 681), /319 free/)
    assert.throws(() => run(family, 1000, 0, '1319'), /319 free/)
    assert.throws(() => run(family, 1000, 0, 'unlimited', '1319'), /319 free/)
  }
  assert.equal(run('android', 1188), 145)
  assert.throws(() => run('android', 1302), /31 free/)
  assert.throws(() => run('iphone', 0, 12), /Missing operator/)
  assert.throws(() => run('iphone', 10, 4, 'unknown'), /Invalid process limit/)
  assert.throws(
    () =>
      checkProcessCapacity(
        'android',
        (...args) => (args.at(-1) === 'ruid=' ? '501\n?' : '1333'),
        501
      ),
    /Cannot read process counts/
  )
})

test('concurrent lab use protects the busy device, the target and memory headroom', () => {
  const phone = { udid: 'phone', state: 'Shutdown' }
  const duo = { udid: 'duo', state: 'Booted' }
  const memory = () => 'System-wide memory free percentage: 38%'
  checkCapacity([phone], 'phone', false, memory)
  checkCapacity([phone, duo], 'phone', true, memory)
  assert.throws(
    () => checkCapacity([phone, duo], 'duo', true, memory),
    /already in use/
  )
  assert.throws(() => checkCapacity([phone, duo], 'phone', false, memory))
  assert.throws(() => checkCapacity([phone, duo, duo], null, true, memory))
  assert.throws(() =>
    checkCapacity([phone, { ...duo, state: 'Booting' }], 'phone', true, memory)
  )
  for (const value of ['', 'System-wide memory free percentage: 25%'])
    assert.throws(
      () => checkCapacity([phone, duo], 'phone', true, () => value),
      /memory/
    )
})
