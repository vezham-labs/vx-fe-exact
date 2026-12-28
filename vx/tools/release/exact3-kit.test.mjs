import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { stageConnected, stageNotes } from '../native/exact3-stage.mjs'
import { kitName, kitRevision, kitSummary, verifyKit } from './exact3-kit.mjs'
import { apps, digest, hash, manifest } from './exact3-payload.mjs'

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
        copyFileSync(join(import.meta.dirname, 'exact3-kit.mjs'), tool)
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
