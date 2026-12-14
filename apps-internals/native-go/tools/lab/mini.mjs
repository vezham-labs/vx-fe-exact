import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  writeFileSync
} from 'node:fs'
import { isIPv4 } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { android } from './android.mjs'
import { apple } from './apple.mjs'
import { connection } from './link.mjs'

process.umask(0o077)
const [family, run, digest, address, port] = process.argv.slice(2)
assert(['iphone', 'ipad', 'android'].includes(family))
assert.match(run, /^[0-9]+$/)
assert.match(digest, /^[0-9a-f]{64}$/)
assert(isIPv4(address) && Number(port) > 1023 && Number(port) <= 65535)
const base = join(homedir(), 'VezhamSim')
const bundle = 'app.vezham.native.go'
const mode = process.env.VX_LAB_VERIFY === '1' ? 'verify' : 'dev'
const bridge = connection(process.env.VX_LAB_TLS, address, Number(port))
const hash = p => createHash('sha256').update(readFileSync(p)).digest('hex')
const cli = (bin, ...args) =>
  execFileSync(bin, args, {
    encoding: 'utf8',
    timeout: 240000,
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim()
const build = { family, run, digest }
const lease = join(base, '.active')
mkdirSync(lease)
try {
  assert(
    !cli('xcrun', 'simctl', 'list', 'devices', 'booted').includes('(Booted)')
  )
  assert(
    !/^emulator-/m.test(cli('adb', 'devices')),
    'Another emulator is running'
  )
  const work = mkdtempSync(join(base, 'live-' + family + '-'))
  const target = family === 'android' ? android : apple
  const result = await target({
    base,
    build,
    mode,
    bridge,
    hash,
    cli,
    bundle,
    work
  })
  const report = {
    ...result,
    family,
    run,
    installedSHA256: digest,
    shutdown: true,
    finishedAt: new Date().toISOString()
  }
  if (mode === 'verify') {
    const file = join(work, 'checked.json')
    writeFileSync(file, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
    console.log('Checked', family, file, hash(file))
  }
  await bridge.control('/finish', report)
  console.log('Closed', family)
} finally {
  rmdirSync(lease)
}
