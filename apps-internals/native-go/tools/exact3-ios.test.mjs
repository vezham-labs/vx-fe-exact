import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  bundle,
  exact,
  packetFor,
  registered,
  registeredLabels,
  sha,
  updates
} from '../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  checkProfile,
  exerciseIos,
  iosTarget,
  observation,
  requestFor,
  verifyIosKit
} from '../../../vx/tools/native-kit/testing/ios-probe.mjs'
import { liveSequence } from './exact3/android-link.mjs'
import { stampSimulator } from './exact3/ios-overlay.mjs'
import { iosSites } from './exact3/ios-sites.mjs'
import { iosClient } from './pairing.mjs'

const device = {
  family: 'iphone',
  name: 'iPhone 17 Pro',
  runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-3',
  type: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
  pid: 414,
  executable: sha('app')
}
const receipt = sha('receipt')
const initial = () => ({
  version: 3,
  pid: device.pid,
  session: randomUUID(),
  generation: 0,
  project: 'notes',
  digest: '',
  state: 'ready'
})
const file = 'app.contract'
const fixture = { [file]: 'é\n  text "A"' }
const mapFor = plan => ({
  digest: sha(plan),
  sources: [{ home: file, file: '/test/' + file, sha256: sha(fixture[file]) }],
  nodes: [
    { file: '/test/' + file, line: 2, col: 3, end_line: 2, extent_col: 7 }
  ]
})
const data = name => {
  const plan = Buffer.from('EXPL' + sha(name === 'logic' ? 'contract' : name))
  return {
    version: 3,
    engine: exact,
    target: iosTarget,
    project:
      name === 'registered' ? registered : name === 'notes' ? 'notes' : 'todos',
    plan: plan.toString('base64'),
    sites: iosSites('/test', fixture, plan, mapFor(plan)).toString('base64'),
    ibc: Buffer.from(
      'IBC0' + sha(name === 'contract' ? 'todos' : name)
    ).toString('base64')
  }
}

test('iOS node sites use public Contract names and byte offsets from the matching compiler map', () => {
  const packet = data('todos')
  const plan = Buffer.from(packet.plan, 'base64')
  const sites = Buffer.from(packet.sites, 'base64')
  assert.equal(sites.subarray(0, 4).toString('hex'), '58535401')
  assert.equal(sites.readUInt8(36), 0)
  assert.equal(sites.readBigUInt64LE(37), 0n)
  assert.equal(sites.readUInt32LE(45), file.length)
  assert.equal(sites.subarray(49, 49 + file.length).toString(), file)
  assert(!sites.includes('/test/'))
  assert.deepEqual(
    Array.from({ length: 6 }, (_, i) =>
      sites.readUInt32LE(49 + file.length + i * 4)
    ),
    [5, 9, 2, 3, 2, 7]
  )
  assert.throws(() =>
    iosSites('/test', fixture, plan, mapFor(Buffer.from('other')))
  )
  assert.throws(() =>
    iosSites('/test', { [file]: 'stale' }, plan, mapFor(plan))
  )
  for (const change of [
    { file: '/different/app.contract' },
    { line: 0 },
    { extent_col: 999 },
    { end_line: 1, extent_col: 1 }
  ]) {
    const map = mapFor(plan)
    Object.assign(map.nodes[0], change)
    assert.throws(() => iosSites('/test', fixture, plan, map))
  }
  const invalidMap = mapFor(plan)
  invalidMap.sources[0].home = '../app.contract'
  assert.throws(() => iosSites('/test', fixture, plan, invalidMap))
  sites[37] ^= 1
  for (const invalid of [
    undefined,
    '',
    data('notes').sites,
    sites.toString('base64')
  ]) {
    assert.throws(() =>
      packetFor({ ...packet, sites: invalid }, initial(), iosTarget)
    )
  }
})

test('iOS simulator kit binds both archives and refuses unexpected contents', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-ios-kit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const setup = {
    bundle,
    engine: exact,
    target: iosTarget,
    format: 1,
    runId: '123',
    attempt: '1',
    commit: '1'.repeat(40),
    executable: sha('exe'),
    plugin: sha('ui')
  }
  for (const item of ['observer', 'simulator']) {
    writeFileSync(join(dir, item + '.zip'), item)
    setup[item] = { sha256: sha(item), files: sha(item + ' tree') }
  }
  const json = JSON.stringify(setup)
  writeFileSync(join(dir, 'build.json'), json)
  assert.deepEqual(verifyIosKit(dir, sha(json)), setup)
  assert.throws(() => verifyIosKit(dir, sha('old')))
  const local = { commit: setup.commit, inputs: sha('frontend') }
  assert.throws(() => verifyIosKit(dir, sha(json), local))
  const { runId, attempt, ...shared } = setup
  const privateKit = {
    ...shared,
    ...local,
    provider: 'private-mini',
    sdk: '27.3',
    xcode: '27C47'
  }
  const check = (data, pin = local) => {
    const text = JSON.stringify(data)
    writeFileSync(join(dir, 'build.json'), text)
    return verifyIosKit(dir, sha(text), pin)
  }
  const build = 'd5378f27-d25b-441e-8842-6a2e3359ec89'
  const cloud = { build, commit: setup.commit }
  const fromCloud = {
    ...shared,
    build,
    product: 'afd08bd3-d25b-441e-8842-6a2e3359ec89',
    workflow: 'defc197c-d25b-441e-8842-6a2e3359ec89',
    provider: 'xcode-cloud',
    scheme: 'ExactMacSecond',
    sdk: '27.3',
    xcode: '27C47'
  }
  const verify = (delta, origin = cloud) => {
    const value = JSON.stringify({ ...fromCloud, ...delta })
    writeFileSync(join(dir, 'build.json'), value)
    return verifyIosKit(dir, sha(value), undefined, origin)
  }
  assert.deepEqual(verify({}), fromCloud)
  for (const delta of [
    { build: fromCloud.workflow },
    { scheme: 'ExactMacFirst' },
    { runId, attempt },
    { commit: '0'.repeat(40) },
    { sdk: '26.5' },
    { workflow: 'unknown' },
    { provider: 'private-mini' }
  ])
    assert.throws(() => verify(delta))
  assert.throws(() => check(fromCloud, null))
  assert.throws(() => check(fromCloud))
  assert.deepEqual(check(privateKit), privateKit)
  assert.throws(() => check(privateKit, null))
  assert.throws(() => check({ ...privateKit, runId, attempt }))
  assert.throws(() => check({ ...privateKit, sdk: '26.5' }))
  assert.throws(() => check({ ...privateKit, inputs: sha('other') }))
  assert.throws(() => check({ ...privateKit, provider: 'hosted' }))
  writeFileSync(join(dir, 'build.json'), json)
  writeFileSync(join(dir, 'observer.zip'), 'other')
  assert.throws(() => verifyIosKit(dir, sha(json)))
  writeFileSync(join(dir, 'observer.zip'), 'observer')
  writeFileSync(join(dir, 'unexpected'), '')
  assert.throws(() => verifyIosKit(dir, sha(json)))
})
test('iOS launch auth covers the nonce, checksum and bytes of each message', () => {
  const current = initial()
  assert.throws(() => packetFor(data('todos'), current))
  const { packet, digest } = packetFor(data('todos'), current, iosTarget)
  const key = randomBytes(32)
  const body = Buffer.from(JSON.stringify(packet))
  const req = requestFor(key, body)
  assert.equal(req.digest, digest)
  assert.equal(
    req.auth,
    createHmac('sha256', key)
      .update(req.nonce + ':' + digest + ':' + body)
      .digest('base64')
  )
  assert.notEqual(requestFor(key, body).auth, req.auth)
  assert.throws(() => requestFor(randomBytes(4), body))
})
test('Apple traces require an unambiguous, successful execution on the requested target', () => {
  checkProfile('iphone', device)
  assert.throws(() => checkProfile('ipad', device))
  assert.throws(() =>
    checkProfile('iphone', { ...device, name: 'Other project' })
  )
  assert.throws(() => checkProfile('duo', { ...device, name: 'iPhone Duo' }))
  const expected = {
    width: 390,
    height: 852,
    labels: [['Desk', '1 item left']],
    screens: [sha('frame')]
  }
  const trace =
    'VX_GO_UI ' +
    JSON.stringify(expected) +
    '\n' +
    "Test Case '-[Observe.Observe testPreserved]' passed (1.1 seconds).\n** TEST EXECUTE SUCCEEDED **\n"
  assert.deepEqual(observation(trace, 'testPreserved'), expected)
  for (const invalid of [
    trace + trace,
    trace.replace('passed', 'failed'),
    trace.replace('SUCCEEDED', 'FAILED'),
    trace.replace('390', '0')
  ])
    assert.throws(() => observation(invalid, 'testPreserved'))
  assert.throws(() => observation(trace, 'testFirstTodo'))
})
test('paired iOS sequence binds each revision to the same lab process, family and screens', async () => {
  const start = initial()
  const next = liveSequence(receipt, data, iosClient, device.family)
  let generation = 0,
    denials = 0,
    status = start,
    report
  const control = async (path, input) => {
    assert.equal(path, '/advance')
    const reply = await next(input)
    if (reply.report) report = reply.report
    const { complete, data, digest } = reply
    return complete ? { complete } : { complete, data, digest }
  }
  const send = async (body, sum, wrong) => {
    const packet = JSON.parse(body)
    const valid = packetFor(data(updates[generation]), status, iosTarget)
    if (
      wrong ||
      JSON.stringify(packet) !== JSON.stringify(valid.packet) ||
      sum !== valid.digest
    ) {
      denials++
      return { ...status, state: 'rejected' }
    }
    status = {
      ...status,
      generation: ++generation,
      project: packet.project,
      digest: sum
    }
    return status
  }
  const observe = async method => {
    const headings = {
      testEmptyNotes: 'Vezham Notes',
      testFirstTodo: 'My tasks',
      testContract: 'Review tasks',
      testReducer: 'Review tasks',
      testAddNote: 'Vezham Notes',
      testEmptyTodos: 'My tasks'
    }
    const heading = headings[method]
    const labels = ['testEmptyReminders', 'testRegistered'].includes(method)
      ? [registeredLabels]
      : method === 'testPreserved'
        ? [['Desk', '1 item left']]
        : [[heading, heading === 'Vezham Notes' ? '0 notes' : '0 items left']]
    if (method === 'testAddNote') labels.push(['Note One', '1 note'])
    if (['testFirstTodo', 'testContract', 'testReducer'].includes(method))
      labels.push([
        method === 'testReducer' ? 'Team Desk' : 'Desk',
        '1 item left'
      ])
    return {
      labels,
      width: 390,
      height: 852,
      screens: labels.map(x => sha(x.join()))
    }
  }
  await exerciseIos({
    initial: start,
    device,
    receipt,
    control,
    send,
    assertOwned: () => assert.equal(status.pid, device.pid),
    observe
  })
  assert.equal(denials, 9)
  assert.equal(generation, updates.length)
  assert.equal(report.rows.length, updates.length + 1)
  assert.equal(report.kind, 'native-go-exact3-ios')
  const replay = liveSequence(receipt, data, iosClient, 'ipad')
  await assert.rejects(replay({ receipt, row: report.rows[0] }))
  const retry = liveSequence(receipt, data, iosClient, 'iphone')
  await retry({ receipt, row: report.rows[0] })
  for (const corrupt of [
    { device: { ...device, pid: 206 } },
    { refusedWrongKey: false },
    { preserved: { labels: [], screens: [] } }
  ])
    await assert.rejects(
      retry({ receipt, row: { ...report.rows[1], ...corrupt } })
    )
})

test('only Native Go stamps the validated app minimum before rendering the simulator plist', () => {
  const base =
    '    let identifier = format!("org.exact.skeleton.{}.development.{session}", manifest.id);'
  const render =
    '    let plist = exact_apple_stamp::plist::render_info_plist(&opts);'
  const input = [
    base,
    '    let mut opts = options();',
    render,
    '    sign();'
  ].join('\n')
  const output = stampSimulator(input)
  assert(
    output.includes(
      'let native_go = session == "vx-go" && manifest.id == "app.vezham.native.go.exact3";'
    )
  )
  assert(
    output.includes(
      'format!("org.exact.skeleton.{}.development.{session}", manifest.id)'
    )
  )
  assert(
    output.endsWith(
      [
        '    let mut opts = options();',
        '    if native_go {',
        '        opts.minimum_os = swift_link::deployment_target(true, Some(&manifest))?.1;',
        '    }',
        render,
        '    sign();'
      ].join('\n')
    )
  )
  for (const changed of [base, render, input + render, input + base, output]) {
    assert.throws(() => stampSimulator(changed), /Unexpected preview source/)
  }
})
