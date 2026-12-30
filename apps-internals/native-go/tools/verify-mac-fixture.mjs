import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import { drive } from '../../../vx/tools/native/simulator.mjs'
import { cachedCompiler } from './lab/compiler.mjs'
import { checkReceipt, home, json } from './previews.mjs'
import { resolveCompiler } from './worker.mjs'

export const verifyMacFixture = async ({
  fixture,
  stage,
  steps,
  assertions
}) => {
  const output = join(home, 'dist/macos'),
    temp = mkdtempSync(join(home, '.exact/fixture-'))
  const report = join(output, fixture + '-passed.json')
  rmSync(report, { force: true })
  let child
  try {
    const source = join(temp, 'switcher'),
      baked = join(temp, 'compiled')
    const app = join(temp, 'NativeGo.app')
    stage(source)
    const suite = JSON.parse(
      execFileSync(
        join(home, 'exact2.mjs'),
        [
          'contract',
          'test',
          join(source, 'app.test.contract'),
          '--app',
          source
        ],
        { cwd: home }
      )
    )
    const { baker, env } = process.env.VX_LAB_BAKER
      ? cachedCompiler()
      : resolveCompiler()
    execFileSync(
      baker,
      [
        source,
        '--out',
        baked,
        '--platform',
        'macos',
        '--target',
        'aarch64-apple-darwin'
      ],
      { env, stdio: ['ignore', 'ignore', 'inherit'] }
    )
    checkReceipt(
      json(join(baked, 'app.module.json')),
      readFileSync(join(baked, 'app.plan')),
      readFileSync(join(baked, 'app.hbc'))
    )
    cpSync(join(output, 'NativeGo.app'), app, { recursive: true })
    for (const file of ['app.hbc', 'app.module.json', 'app.plan'])
      copyFileSync(
        join(baked, file),
        join(app, 'Contents/Resources/Previews/todos', file)
      )
    execFileSync('codesign', [
      '--force',
      '--sign',
      '-',
      '--timestamp=none',
      app
    ])
    execFileSync('codesign', ['--verify', '--strict', '--deep', app])
    child = spawn(join(app, 'Contents/MacOS/NativeGo'), [], {
      env: {
        PATH: process.env.PATH,
        HOME: temp,
        TMPDIR: temp,
        EXACT_AGENT: '1',
        EXACT_FEEDBACK: '0'
      },
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 45000
    })
    const result = await drive(suite, child.stdout, child.stdin)
    assert.equal(result.steps, steps)
    assert.equal(result.assertions, assertions)
    const proof = {
      platform: 'macos',
      fixture: fixture === 'stock' ? 'android-stock' : fixture,
      pid: child.pid,
      ...result,
      passedAt: new Date().toISOString()
    }
    writeFileSync(report, JSON.stringify(proof, null, 2) + '\n')
    console.log('Verified Contract on macOS', proof)
  } finally {
    child?.stdin.end()
    rmSync(temp, { recursive: true, force: true })
  }
}
