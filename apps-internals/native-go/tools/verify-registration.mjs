import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { checkout, home } from './previews.mjs'
import { toolEnvironment } from './worker.mjs'

const root = mkdtempSync(join(realpathSync(tmpdir()), 'vx-unbundled-'))
try {
  const shell = join(root, 'apps-internals/native-go'),
    app = join(root, 'apps/orders-native')
  mkdirSync(app, { recursive: true })
  mkdirSync(join(shell, 'dist'), { recursive: true })
  cpSync(join(home, 'tools'), join(shell, 'tools'), { recursive: true })
  symlinkSync(join(home, 'dist/macos'), join(shell, 'dist/macos'))
  for (const name of ['app.json', 'exact.mjs'])
    copyFileSync(join(home, name), join(shell, name))
  for (const name of [
    'app.json',
    'app.ts',
    'app.contract',
    'tsconfig.json',
    'exact.mjs'
  ])
    copyFileSync(join(home, name), join(app, name))
  const manifest = join(app, 'package.json')
  writeFileSync(
    manifest,
    JSON.stringify({ name: 'orders-native', private: true })
  )
  const exec = (name, args = []) =>
    execFileSync(
      process.execPath,
      [join(shell, 'tools', name + '.mjs'), ...args],
      {
        cwd: app,
        env: {
          ...toolEnvironment(),
          EXACT: checkout(),
          VX_NATIVE_PRODUCT: 'orders',
          VX_GO_CHECK: '1'
        },
        encoding: 'utf8',
        timeout: 120000
      }
    )
  exec('register')
  const first = readFileSync(manifest, 'utf8')
  exec('register')
  assert.equal(first, readFileSync(manifest, 'utf8'))
  const output = exec('preview', ['macos'])
  assert.match(output, /Live orders 1/)
  console.log(
    'Verified a third unbundled project with the existing signed macOS binary'
  )
} finally {
  rmSync(root, { recursive: true, force: true })
}
