import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

import { hash, manifest } from '../native-kit/exact3-payload.mjs'
import { restoreClient } from './exact3-notes-pair.mjs'

const executable = 'Contents/MacOS/Vezham Notes'
export const verifyRestore = app => {
  assert(
    isAbsolute(app) && lstatSync(app).isDirectory(),
    'Select the private Notes restore app'
  )
  const rows = manifest(app)
  const bundle = hash(JSON.stringify(rows))
  assert.equal(bundle, restoreClient.bundle, 'Wrong Notes restore bundle')
  assert.equal(
    rows.find(row => row.file === executable)?.sha256,
    restoreClient.executable
  )
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  return bundle
}

// vx-bot/NOTE: The compressed stream contains only concatenated bytes. Paths, modes and boundaries come from the reviewed manifest alone.
const files = JSON.parse(
  readFileSync(new URL('./exact3-notes-client.json', import.meta.url), 'utf8')
)
assert.equal(hash(JSON.stringify(files)), restoreClient.bundle)
const size = files.reduce((count, row) => count + row.size, 0)
const pack = app => {
  const parts = files.map(row => {
    const bytes = readFileSync(join(app, row.file))
    assert.equal(bytes.length, row.size)
    assert.equal(hash(bytes), row.sha256)
    return bytes
  })
  return gzipSync(Buffer.concat(parts, size))
}

export const openRestore = (archive, expected, app) => {
  assert.match(
    expected,
    /^[a-f0-9]{64}$/,
    'Set the reviewed private package digest'
  )
  const info = lstatSync(archive)
  assert(
    info.isFile() &&
      info.nlink === 1 &&
      info.size > 0 &&
      info.size <= size + 1048576,
    'Expected a standalone restore package'
  )
  const packed = readFileSync(archive)
  assert.equal(hash(packed), expected, 'Wrong private restore package')
  assert(isAbsolute(app))
  mkdirSync(app, { mode: 0o700 })
  try {
    const bytes = gunzipSync(packed, { maxOutputLength: size })
    assert.equal(bytes.length, size, 'Incomplete private client')
    let offset = 0
    for (const row of files) {
      const content = bytes.subarray(offset, offset + row.size)
      assert.equal(hash(content), row.sha256, 'Changed restore component')
      const file = join(app, row.file)
      mkdirSync(dirname(file), { mode: 0o700, recursive: true })
      writeFileSync(file, content, { mode: 0o600, flag: 'wx' })
      chmodSync(file, row.mode)
      offset += row.size
    }
    return verifyRestore(app)
  } catch (error) {
    rmSync(app, { recursive: true, force: true })
    throw error
  }
}

export const notesRecovery = async () => {
  const restoreBundle = verifyRestore(process.env.NOTES_MAC_APP)
  const { recoverRelease } =
    await import('../../../apps/notes-native/exact3/release.mjs')
  return async (dir, proof) => {
    assert.equal(verifyRestore(process.env.NOTES_MAC_APP), restoreBundle)
    const result = await recoverRelease(dir, proof)
    assert.equal(verifyRestore(process.env.NOTES_MAC_APP), restoreBundle)
    return { ...result, restoreBundle }
  }
}

if (import.meta.main) {
  const [action, folder] = process.argv.slice(2)
  assert.equal(process.argv.length, 4)
  assert(isAbsolute(folder))
  process.umask(0o077)
  const archive = join(folder, 'notes-restore.gz')
  if (action === 'pack') {
    assert(process.env.GITHUB_ACTIONS !== 'true')
    const checkout = realpathSync(resolve(import.meta.dirname, '../../..'))
    const parent = relative(checkout, realpathSync(dirname(folder)))
    assert(
      parent === '..' || parent.startsWith('..' + sep),
      'Keep the private client outside the checkout'
    )
    const app = process.env.NOTES_MAC_APP
    verifyRestore(app)
    mkdirSync(folder, { mode: 0o700 })
    const bytes = pack(app)
    writeFileSync(archive, bytes, { flag: 'wx', mode: 0o600 })
    console.log('Private Notes package SHA-256 ' + hash(bytes))
  } else {
    assert.equal(action, 'open')
    const result = openRestore(
      archive,
      process.env.VX_NOTES_PACKAGE_SHA256,
      join(folder, 'Vezham Notes.app')
    )
    console.log('Verified Notes restore bundle ' + result)
  }
}
