import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { cli, env, invoke } from '../../../../vx/tools/native/exact3.mjs'
import {
  digest,
  manifest,
  proofDigest
} from '../../../../vx/tools/release/exact3-payload.mjs'
import { verifyLaunches } from './recovery.mjs'
import { connected } from './run.mjs'

const executable = 'Contents/MacOS/ConnectedTodos'
const resources = app =>
  manifest(app).filter(
    row =>
      row.file !== executable &&
      !row.file.startsWith('Contents/_CodeSignature/')
  )

// vx-bot/NOTE: Run only the app produced and verified inside this invocation. Keep ad hoc code signing separate from the reproducibility sample.
export const recoverRelease = async (folder, proof) => {
  assert.equal(proof.product, 'todos')
  assert.equal(proofDigest(proof), proof.digest)
  const bundle = 'ConnectedTodos.app'
  const source = join(folder, 'payload', bundle)
  assert.deepEqual(manifest(source), proof.payload)
  const dir = mkdtempSync(join(folder, 'recovery-'))
  try {
    const copy = join(dir, bundle)
    cpSync(source, copy, { recursive: true, errorOnExist: true, force: false })
    assert.deepEqual(manifest(copy), proof.payload)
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
    assert.deepEqual(resources(copy), resources(source))
    const fixtures = () => ({
      api: digest(process.env.TODO_API_BIN),
      restore: digest(
        join(process.env.TODO_RESTORE_MAC, 'Contents/MacOS/Connected Todos')
      )
    })
    const baseline = fixtures()
    const launches = await connected({
      target: 'connected-release',
      cli,
      env,
      invoke,
      releaseApp: copy
    })
    assert.deepEqual(manifest(source), proof.payload)
    assert.deepEqual(fixtures(), baseline)
    const steps = verifyLaunches(launches)
    console.log(
      'PASS Todos release recovery, unsigned bundle unchanged',
      proof.digest
    )
    return { ...baseline, steps, launches }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
