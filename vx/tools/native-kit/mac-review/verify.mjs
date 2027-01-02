import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

import { digest } from './inputs.mjs'

export const receive = (dir, report, info) => {
  assert.deepEqual(report.info, info)
  // vx-bot/NOTE: Pass the same verified bytes to the extractor. Never reopen the downloaded file.
  const bytes = readFileSync(join(dir, 'review.zip'))
  assert.equal(digest(bytes), report.archive)
  const root = join(
    homedir(),
    'Library/Application Support/Vezham/Mac Reviews',
    info.product
  )
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const out = mkdtempSync(join(root, info.inputs.slice(0, 10) + '-'))
  try {
    execFileSync(
      '/usr/bin/python3',
      ['-I', '-B', join(import.meta.dirname, 'unpack.py')],
      {
        cwd: out,
        input: bytes
      }
    )
    const app = join(out, readdirSync(out)[0])
    const field = name =>
      execFileSync(
        '/usr/bin/plutil',
        ['-extract', name, 'raw', '-o', '-', join(app, 'Contents/Info.plist')],
        { encoding: 'utf8' }
      ).trim()
    assert.equal(field('CFBundleIdentifier'), info.id)
    const name = field('CFBundleExecutable')
    assert(name && basename(name) === name)
    const exe = join(app, 'Contents/MacOS', name)
    assert.equal(digest(readFileSync(exe)), report.executable)
    execFileSync('/usr/bin/lipo', ['-verify_arch', 'arm64', exe])
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', '--deep', app])
    writeFileSync(
      join(out, 'verified.json'),
      JSON.stringify(report, null, 2) + '\n',
      { flag: 'wx' }
    )
    console.log(
      'Verified',
      info.tests.length,
      'Contract cases, identity, arm64, checksums and signature.\n' + app
    )
    return app
  } catch (error) {
    rmSync(out, { recursive: true, force: true })
    throw error
  }
}
