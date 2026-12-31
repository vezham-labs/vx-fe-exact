import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'

import {
  kitName,
  kitRevision,
  kitSummary,
  verifyKit
} from '../native-kit/exact3-kit.mjs'
import { apps, digest, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { stageConnected, stageNotes } from '../native-kit/exact3-stage.mjs'
import { certificateDigest } from '../native/android-fixture/signer.mjs'
import { fixtureTransfer } from '../native/android-fixture/transfer.mjs'
import { androidStats, verifyAndroidStart } from './android-start.mjs'
import { verifyMobileReports } from './exact3-mobile-evidence.mjs'
import { startupStats, verifyIOSStart } from './ios-start.mjs'
import { emptySeedDigest } from './mobile-start.mjs'

const fixture = (t, product = 'todos', target = 'ios') => {
  const root = mkdtempSync(join(tmpdir(), 'vx-kit-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'kit')
  const source = join(root, 'inputs')
  mkdirSync(dir)
  if (target === 'ios') {
    const stage = product === 'todos' ? stageConnected : stageNotes
    stage(source, target)
  } else {
    // vx-bot/NOTE: Keep this test offline. The hosted Android build checks the signed APK and actual AAR bytes.
    const provider = apps[product].provider.split('/')[1]
    const folder = join(source, 'modules', provider, 'android')
    mkdirSync(folder, { recursive: true })
    for (const name of ['app.contract', 'app.json', 'app.ts'])
      writeFileSync(join(source, name), name)
    writeFileSync(join(folder, '../module.contract'), 'test')
    writeFileSync(join(folder, 'PilotStore.kt'), 'test')
    writeFileSync(
      join(folder, product === 'todos' ? 'TodoStore.kt' : 'Notebook.kt'),
      'test'
    )
  }
  const file = target === 'ios' ? 'simulator.zip' : 'emulator.apk'
  const payload = join(dir, file)
  const receipt = join(dir, 'build.json')
  writeFileSync(payload, Buffer.alloc(300003, 7))
  const companion = join(dir, 'fixture.apk')
  if (target === 'android') writeFileSync(companion, 'fixture-test-only')
  const proof = {
    id: '4321',
    attempt: '2',
    commit: 'b'.repeat(40),
    product,
    target,
    bundle: apps[product].id,
    exact: kitRevision,
    purpose: 'lab-only',
    inputs: manifest(source),
    file,
    ...(target === 'ios'
      ? { appSHA256: hash('fixture app') }
      : { fixtureSHA256: digest(companion) }),
    sha256: digest(payload)
  }
  const name = kitName(proof)
  const save = delta => {
    const bytes = JSON.stringify({ ...proof, ...delta }, null, 2) + '\n'
    writeFileSync(receipt, bytes)
    return hash(bytes)
  }
  const sha = save({})
  return { root, dir, proof, payload, receipt, name, sha, save }
}

for (const product of Object.keys(apps)) {
  for (const target of ['ios', 'android']) {
    test(
      product +
        ' ' +
        target +
        ' handoff works with a standalone verifier and the job summary',
      t => {
        const { root, dir, proof, name, sha } = fixture(t, product, target)
        assert.equal(
          name,
          'exact3-' + product + '-' + target + '-4321-2-' + proof.commit
        )
        const summary = kitSummary(dir, proof)
        const env = Object.fromEntries(
          [...summary.matchAll(/^export (VX_KIT_\w+)=(.+)$/gm)].map(
            ([, key, value]) => [key, value]
          )
        )
        assert.deepEqual(env, { VX_KIT_NAME: name, VX_KIT_RECEIPT_SHA256: sha })
        assert.deepEqual(verifyKit(dir, name, sha), proof)
        const tool = join(root, 'check.mjs')
        copyFileSync(
          join(import.meta.dirname, '../native-kit/exact3-kit.mjs'),
          tool
        )
        const message = execFileSync(process.execPath, [tool], {
          cwd: root,
          env: { ...env, VX_KIT_DIR: dir },
          encoding: 'utf8'
        })
        assert(message.includes(proof.bundle) && message.includes(proof.sha256))
      }
    )
  }
}

test('a different run, retry, product, target or commit cannot reuse the same receipt', t => {
  const { dir, name, sha, proof } = fixture(t)
  for (const delta of [
    { id: '123' },
    { attempt: '1' },
    { attempt: '0' },
    { commit: 'c'.repeat(40) },
    { product: 'notes' },
    { target: 'android' }
  ])
    assert.throws(() => verifyKit(dir, kitName({ ...proof, ...delta }), sha))
  assert.throws(() => verifyKit(dir, name, undefined))
  assert.throws(() => verifyKit(dir, name, sha.slice(0, 12)))
})

test('a replaced package still fails if its local receipt was replaced too', t => {
  const { dir, payload, name, sha, save, proof } = fixture(t)
  const changed = Buffer.alloc(300003, 7)
  changed[changed.length - 1]++
  writeFileSync(payload, changed)
  assert.throws(() => verifyKit(dir, name, sha), /Package differs/)
  assert.throws(() => kitSummary(dir, proof), /Package differs/)
  save({ sha256: digest(payload) })
  assert.throws(() => verifyKit(dir, name, sha), /receipt differs/)
  assert.throws(() => kitSummary(dir, proof))
})

test('reject wrong Exact pin, app ID, file, purpose or invalid inputs even with a matching checksum', t => {
  const { dir, proof, name, save } = fixture(t)
  const first = proof.inputs[0]
  for (const delta of [
    { exact: '0'.repeat(40) },
    { bundle: 'app.vezham.todos' },
    { file: '../simulator.zip' },
    { purpose: 'device' },
    { appSHA256: undefined },
    { appSHA256: 'malformed' },
    { inputs: [] },
    { inputs: [...proof.inputs, first] },
    { inputs: [...proof.inputs, { ...first, file: '../other' }] },
    { inputs: proof.inputs.filter(row => row.file !== 'app.contract') },
    { inputs: proof.inputs.filter(row => !row.file.endsWith('.swift')) }
  ])
    assert.throws(() => verifyKit(dir, name, save(delta)))
})

test('the shared Android driver alone cannot stand in for the product module', t => {
  const { dir, name, proof, save } = fixture(t, 'todos', 'android')
  for (const file of ['module.contract', 'TodoStore.kt', 'PilotStore.kt']) {
    const inputs = proof.inputs.filter(row => !row.file.endsWith('/' + file))
    assert.throws(() => verifyKit(dir, name, save({ inputs })), /Missing/)
  }
})

test('refuse extra files and links to an external receipt or package', t => {
  const { root, dir, name, sha, payload, receipt } = fixture(t)
  const extra = join(dir, 'extra')
  writeFileSync(extra, 'extra')
  assert.throws(() => verifyKit(dir, name, sha), /just the receipt/)
  rmSync(extra)
  for (const source of [payload, receipt]) {
    const other = join(root, 'other')
    renameSync(source, other)
    symlinkSync(other, source)
    assert.throws(() => verifyKit(dir, name, sha), /regular/)
    rmSync(source)
    renameSync(other, source)
  }
  const alias = join(root, 'copy')
  symlinkSync(dir, alias, 'dir')
  assert.throws(() => verifyKit(alias, name, sha))
})

test('Android recovery requires a distinct verified test-only package', t => {
  const { dir, name, sha, save, proof, payload } = fixture(
    t,
    'notes',
    'android'
  )
  assert.throws(() => verifyKit(dir, name, save({ fixtureSHA256: undefined })))
  save({})
  const app = join(dir, 'fixture.apk')
  writeFileSync(app, 'modified')
  assert.throws(() => verifyKit(dir, name, sha), /Test fixture differs/)
  copyFileSync(payload, app)
  assert.throws(
    () => verifyKit(dir, name, save({ fixtureSHA256: proof.sha256 })),
    /Fixture cannot be the app/
  )
  execFileSync('bash', [
    '-n',
    join(import.meta.dirname, '../native/android-fixture/package-fixture.sh')
  ])
})

test('Android seed and capture are bound to one emulator and both installed packages', t => {
  const { root, dir, name, sha, proof } = fixture(t, 'notes', 'android')
  const file = join(root, 'input.sqlite')
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE notes (body TEXT) STRICT')
  db.close()
  const expected = Buffer.from(digest(file), 'hex').toString('base64url')
  const out = join(root, 'result.sqlite')
  const serial = 'emulator-5584'
  const options = {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: sha,
    VX_ANDROID_SERIAL: serial,
    VX_FIXTURE_RUN: 'e'.repeat(32)
  }
  let seed,
    previous,
    fixtureHash = proof.fixtureSHA256,
    running = false,
    calls = 0
  const command = (flag, pin, tool, ...args) => {
    assert.equal(pin, serial)
    assert.equal(flag, '-s')
    if (tool === 'emu') return 'Medium_Phone_API_36.1'
    assert.equal(tool, 'shell')
    if (args[0] === 'getprop') {
      if (args[1].endsWith('abilist')) return 'arm64-v8a'
      return args[1].endsWith('sdk') ? '36' : '1'
    }
    if (args[0] === 'ps') return running ? proof.bundle : 'NAME'
    if (args[0] === 'pm') return 'package:/data/app/' + args[2] + '/base.apk'
    if (args[0] === 'sha256sum')
      return args[1].includes('.fixture/') ? fixtureHash : proof.sha256
    assert.equal(
      args.at(-1),
      proof.bundle + '.fixture/app.vezham.lab.PilotTest'
    )
    calls++
    if (args.includes('seed')) seed = args[args.indexOf('seed') + 1]
    if (args.includes('previous')) previous = args[args.indexOf('previous') + 1]
    return (
      'INSTRUMENTATION_RESULT: fixture=' +
      (args.includes('seed') ? expected : seed) +
      '\nINSTRUMENTATION_CODE: -1'
    )
  }
  const client = fixtureTransfer(options, command)
  assert.throws(() =>
    fixtureTransfer({ ...options, VX_ANDROID_SERIAL: 'physical' }, command)
  )
  client.seed(file)
  assert.deepEqual(
    gunzipSync(Buffer.from(seed, 'base64url')),
    readFileSync(file)
  )
  client.capture(out)
  assert.equal(digest(out), digest(file))
  client.seed(file, out)
  assert.equal(previous, expected)
  running = true
  assert.throws(() => client.seed(file), /Close the lab app/)
  running = false
  fixtureHash = 'a'.repeat(64)
  assert.throws(() => client.capture(out), /APK changed/)
  assert.equal(calls, 3)
})

test('single Android certificate is stable across apksigner output formats', () => {
  const sha = '1a'.repeat(32)
  const count = 'Number of signers: 1\n'
  const key = 'V3.0 Signer: public key SHA-256 digest: ' + 'b'.repeat(64)
  const current = 'V3.0 Signer: certificate SHA-256 digest: ' + sha
  const prior = 'Signer #1 certificate SHA-256 digest: ' + sha
  assert.equal(certificateDigest(count + current + '\n' + key), sha)
  assert.equal(
    certificateDigest((count + prior + '\n').replaceAll('\n', '\r\n')),
    sha
  )
  for (const input of [
    count + key,
    current,
    count + current + '\n' + prior,
    count + count + current,
    count + current.slice(0, -1),
    count + prior.replace('#1', '#2'),
    count + current.replace('V3.0', 'unknown'),
    count.replace('1', '2') + current
  ])
    assert.throws(() => certificateDigest(input))
})

test('the installed Android reports must belong to this kit and verify a single receipt after replay', t => {
  const { root, dir, name, sha, proof } = fixture(t, 'todos', 'android')
  const file = join(root, 'android-todos.json')
  const report = {
    kit: name,
    receipt: sha,
    bundle: proof.bundle,
    api: '36',
    serial: 'emulator-5554',
    system: 'test/sdk_arm64:16/test',
    launches: ['offline', 'lost', 'member', 'other', 'replay', 'reopen'].map(
      (label, i) => ({
        label,
        pid: String(200 + i),
        frames: 1,
        start:
          'Status: ok\nActivity: ' +
          proof.bundle +
          '/exact.android.ExactActivity'
      })
    ),
    storage: {
      verified: 'closed-copies-and-go',
      attempts: 2,
      receipts: 1,
      cursor: 1
    }
  }
  const check = (change = {}) => {
    writeFileSync(file, JSON.stringify({ ...report, ...change }))
    return verifyMobileReports(dir, name, sha, root)
  }
  assert.deepEqual(check(), { name, recoveryLaunches: 6, foldRuns: 0 })
  const env = {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: sha,
    VX_LAB_REPORTS: root
  }
  const launches = report.launches.map(({ pid }, i) => ({
    label: i ? 'repeat-' + i : 'first',
    pid,
    am: [
      'Status: ok',
      'LaunchState: COLD',
      'Activity: ' + proof.bundle + '/exact.android.ExactActivity',
      'TotalTime: 160',
      'Complete'
    ].join('\n'),
    totalTimeMs: 160,
    rssKiB: 212000,
    uiSHA256: hash('screen')
  }))
  const startup = {
    ...report,
    kind: 'android-startup',
    product: 'todos',
    start: new Date().toISOString(),
    settleMs: 20000,
    seedSHA256: emptySeedDigest(root),
    launches,
    stats: androidStats(launches, proof.bundle)
  }
  assert.equal(verifyAndroidStart(env, startup).launches, 6)
  for (const delta of [
    { system: 'other' },
    { api: '35' },
    { serial: 'physical' },
    { receipt: hash('other') },
    { seedSHA256: hash('not empty') },
    { stats: { ...startup.stats, firstMs: 12 } }
  ]) {
    assert.throws(() => verifyAndroidStart(env, { ...startup, ...delta }))
  }
  assert.throws(() => check({ receipt: hash('unrelated') }))
  assert.throws(() => check({ kit: name + '-other' }))
  assert.throws(() => check({ storage: { ...report.storage, receipts: 2 } }))
  assert.throws(() => check({ launches: report.launches.slice(0, -1) }))
  assert.throws(() =>
    check({ launches: report.launches.map(l => ({ ...l, pid: '5' })) })
  )
  assert.throws(() =>
    check({ launches: report.launches.map(l => ({ ...l, frames: 0 })) })
  )
  assert.throws(() => check({ serial: 'hardware' }))
})

test('Apple evidence requires all three recovery suites and the same Duo across fold positions', t => {
  const { root, dir, name, sha, proof } = fixture(t, 'notes', 'ios')
  const save = (family, report) =>
    writeFileSync(join(root, family + '-notes.json'), JSON.stringify(report))
  const verify = () => verifyMobileReports(dir, name, sha, root)
  const sample = (label, i) => ({
    label,
    pid: i + 1,
    treeSHA256: hash(label),
    launchProxyMs: 100
  })
  const copies = {
    seed: hash('a'),
    opened: hash('a'),
    edited: hash('b'),
    pinned: hash('c'),
    trashed: hash('d'),
    restored: hash('e'),
    newer: hash('f'),
    refused: hash('f')
  }
  const storage = {
    verified: 'notes-sqlite-copies-only',
    revision: 5,
    sha256: copies
  }
  const report = {
    kit: name,
    receipt: sha,
    bundle: proof.bundle,
    fingerprint: proof.appSHA256,
    packageSHA256: proof.sha256,
    launches: ['opened', 'edited', 'trashed', 'restored', 'refused'].map(
      sample
    ),
    storage
  }
  const device = (family, model) => ({
    family,
    deviceType: 'com.apple.CoreSimulator.SimDeviceType.' + model,
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-3'
  })
  const phone = { ...report, device: device('iphone', 'iPhone-17-Pro') }
  const duo = device('duo', 'iPhone-Duo')
  save('iphone', phone)
  save('ipad', {
    ...report,
    device: device('ipad', 'iPad-Pro-11-inch-M5-12GB')
  })
  save('duo', { ...report, device: duo })
  assert.throws(verify, /ENOENT/)
  const poses = [0, 130, 180, 0].map(requested => ({
    requested,
    got: requested,
    width: requested ? 951 : 466,
    split: requested !== 0,
    draftRetained: true,
    actionEnabled: true
  }))
  const fold = {
    ...report,
    device: duo,
    launches: [sample('draft-fold', 0)],
    original: 0,
    poses
  }
  save('fold', fold)
  assert.deepEqual(verify(), { name, recoveryLaunches: 15, foldRuns: 1 })
  const env = {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: sha,
    VX_LAB_REPORTS: root,
    VX_LAB_FAMILY: 'iphone',
    VX_NOTES_SEED_SHA256: copies.seed
  }
  const launches = Array.from({ length: 6 }, (_, i) => ({
    ...sample(i ? 'repeat-' + i : 'first', i + 100),
    rssKiB: 1024,
    revision: 2,
    mainStallMs: 0,
    pendingFrames: 0,
    viewport: [0, 0, 380, 644]
  }))
  const startup = {
    ...phone,
    launches,
    stats: startupStats(launches),
    kind: 'ios-startup',
    start: new Date().toISOString(),
    product: 'notes',
    settleMs: 20000,
    seedSHA256: copies.seed
  }
  assert.equal(verifyIOSStart(env, startup).launches, 6)
  const unknown = hash('outside the recovery matrix')
  assert.throws(
    () =>
      verifyIOSStart(
        { ...env, VX_NOTES_SEED_SHA256: unknown },
        { ...startup, seedSHA256: unknown }
      ),
    /absent from the verified recovery records/
  )
  for (const delta of [
    { device: duo },
    { kind: 'recovery' },
    { fingerprint: hash('bad') },
    { settleMs: 0 },
    { stats: { ...startup.stats, firstMs: 0 } },
    { seedSHA256: hash('wrong') }
  ])
    assert.throws(() => verifyIOSStart(env, { ...startup, ...delta }))

  for (const delta of [
    { poses: poses.slice(1) },
    { poses: poses.map(p => ({ ...p, split: false })) },
    { poses: poses.map(p => ({ ...p, draftRetained: false })) },
    {
      device: { ...duo, runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-2' }
    }
  ]) {
    save('fold', { ...fold, ...delta })
    assert.throws(verify)
  }
  save('fold', fold)
  for (const delta of [
    { fingerprint: hash('wrong') },
    { device: duo },
    {
      storage: { ...storage, sha256: { ...copies, refused: hash('rewritten') } }
    }
  ]) {
    save('iphone', { ...phone, ...delta })
    assert.throws(verify)
  }
})
