// vx-bot/NOTE: Keep this file portable. Run a reviewed copy on the lab Mac, never code from a downloaded package.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  closeSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync
} from 'node:fs'
import { join } from 'node:path'

export const kitRevision = 'c4ad19469dad4a860ec2389223e894a86c683187'
const bundles = {
  todos: 'app.vezham.todos.exact3.connected',
  notes: 'app.vezham.notes.exact3'
}
const sha256 = /^[0-9a-f]{64}$/
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

const packageDigest = path => {
  const info = lstatSync(path)
  assert(info.isFile() && info.size > 0, 'Expected a nonempty regular package')
  const file = openSync(path, 'r')
  try {
    const hash = createHash('sha256')
    const buffer = Buffer.alloc(256 * 1024)
    let size = 0
    for (;;) {
      const count = readSync(file, buffer)
      if (!count) break
      hash.update(buffer.subarray(0, count))
      size += count
    }
    assert.equal(size, info.size, 'Package size changed')
    return hash.digest('hex')
  } finally {
    closeSync(file)
  }
}

export const kitName = ({ product, target, id, attempt, commit }) =>
  ['exact3', product, target, id, attempt, commit].join('-')

export const verifyKit = (dir, name, expected) => {
  assert(
    dir && lstatSync(dir).isDirectory(),
    'Set VX_KIT_DIR to the extracted artifact directory'
  )
  assert.match(
    name,
    /^exact3-(todos|notes)-(ios|android)-[1-9]\d*-[1-9]\d*-[a-f0-9]{40}$/,
    'Set VX_KIT_NAME from the reviewed Actions run'
  )
  assert.match(
    expected,
    sha256,
    'Set VX_KIT_RECEIPT_SHA256 from the same job summary'
  )
  const receipt = join(dir, 'build.json')
  const info = lstatSync(receipt)
  assert(
    info.isFile() && info.size <= 256 * 1024,
    'Expected a regular build receipt'
  )
  const bytes = readFileSync(receipt)
  assert.equal(
    sha(bytes),
    expected,
    'Build receipt differs from the reviewed job'
  )
  const proof = JSON.parse(bytes)
  const [, product, target, id, attempt, commit] = name.split('-')
  const file = target === 'ios' ? 'simulator.zip' : 'emulator.apk'
  const { inputs, sha256: digest, appSHA256, fixtureSHA256 } = proof
  if (target === 'ios')
    assert.match(
      appSHA256,
      sha256,
      'Missing or invalid installed app fingerprint'
    )
  else {
    assert.match(fixtureSHA256, sha256, 'Missing fixture fingerprint')
    assert.equal(
      packageDigest(join(dir, 'fixture.apk')),
      fixtureSHA256,
      'Test fixture differs from verified receipt'
    )
    assert.notEqual(fixtureSHA256, digest, 'Fixture cannot be the app')
  }
  assert.deepEqual(
    proof,
    {
      id,
      attempt,
      commit,
      product,
      target,
      bundle: bundles[product],
      exact: kitRevision,
      purpose: 'lab-only',
      inputs,
      file,
      ...(target === 'ios' ? { appSHA256 } : { fixtureSHA256 }),
      sha256: digest
    },
    'Receipt does not match the selected run, app and platform'
  )
  assert(Array.isArray(inputs) && inputs.length, 'Missing staged inputs')
  const paths = new Set()
  for (const row of inputs) {
    assert.match(row.file, /^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/)
    assert(!paths.has(row.file), 'Duplicate staged input')
    paths.add(row.file)
    assert(Number.isSafeInteger(row.size) && row.size > 0)
    assert(Number.isSafeInteger(row.mode) && row.mode >= 0 && row.mode <= 0o777)
    assert.match(row.sha256, sha256)
  }
  for (const source of ['app.contract', 'app.json', 'app.ts'])
    assert(paths.has(source), 'Missing ' + source)
  const [moduleDir, implementation] =
    product === 'todos'
      ? ['modules/todo-store', 'TodoStore']
      : ['modules/notebook', 'Notebook']
  const provider =
    target === 'ios'
      ? 'apple/' + implementation + '.swift'
      : 'android/' + implementation + '.kt'
  assert(
    paths.has(moduleDir + '/module.contract'),
    'Missing module declaration'
  )
  assert(paths.has(moduleDir + '/' + provider), 'Missing platform provider')
  if (target === 'android')
    assert(
      paths.has(moduleDir + '/android/PilotStore.kt'),
      'Missing SQLite driver'
    )
  assert.match(digest, sha256)
  assert.deepEqual(
    readdirSync(dir).sort(),
    target === 'ios'
      ? ['build.json', file]
      : ['build.json', file, 'fixture.apk'],
    'Expected just the receipt and the verified packages'
  )
  assert.equal(
    packageDigest(join(dir, file)),
    digest,
    'Package differs from the verified receipt'
  )
  return proof
}

export const kitSummary = (dir, proof) => {
  const name = kitName(proof)
  const receipt = sha(readFileSync(join(dir, 'build.json')))
  assert.deepEqual(verifyKit(dir, name, receipt), proof)
  return [
    '### Exact 3 simulator package',
    'Check these values against the selected run and attempt before installing.',
    '```sh',
    'export VX_KIT_NAME=' + name,
    'export VX_KIT_RECEIPT_SHA256=' + receipt,
    '```',
    'Package SHA-256 `' + proof.sha256 + '`',
    ''
  ].join('\n')
}

if (import.meta.main) {
  const { VX_KIT_DIR, VX_KIT_NAME, VX_KIT_RECEIPT_SHA256 } = process.env
  const kit = verifyKit(VX_KIT_DIR, VX_KIT_NAME, VX_KIT_RECEIPT_SHA256)
  console.log('Verified package only', kit.bundle, kit.file, kit.sha256)
}
