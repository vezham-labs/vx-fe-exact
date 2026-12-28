import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { apps, manifest, proofDigest } from './exact3-payload.mjs'
import { copyForRecovery } from './exact3-work.mjs'

const resources = (app, executable) =>
  manifest(app).filter(
    row =>
      row.file !== executable &&
      !row.file.startsWith('Contents/_CodeSignature/')
  )

// vx-bot/NOTE: Run a local ad hoc copy of this invocation's verified app. The unsigned sample must keep its original bytes and modes.
export const withRecoveryCopy = async (folder, proof, product, exercise) => {
  assert.equal(proof.product, product)
  assert.equal(proofDigest(proof), proof.digest)
  const name = apps[product].executable
  const bundle = name + '.app'
  const executable = 'Contents/MacOS/' + name
  const source = join(folder, 'payload', bundle)
  const dir = mkdtempSync(join(folder, 'recovery-'))
  try {
    const copy = join(dir, bundle)
    copyForRecovery(source, copy, proof.payload)
    execFileSync('/usr/bin/codesign', [
      '--force',
      '--sign',
      '-',
      '--timestamp=none',
      copy
    ])
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', copy])
    const stamp = execFileSync(
      '/usr/bin/dwarfdump',
      ['--uuid', join(copy, executable)],
      { encoding: 'utf8' }
    )
    assert(stamp.startsWith('UUID: ' + proof.symbolUuid + ' (arm64) '))
    assert.deepEqual(resources(copy, executable), resources(source, executable))
    const signed = manifest(copy)
    const result = await exercise(copy)
    assert.deepEqual(manifest(copy), signed)
    assert.deepEqual(manifest(source), proof.payload)
    console.log(
      'PASS',
      product,
      'release recovery, unsigned bundle unchanged',
      proof.digest
    )
    return result
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
