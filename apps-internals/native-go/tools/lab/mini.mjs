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
import {
  checkCapacity,
  checkProcessCapacity,
  isFamily,
  validateJob
} from './jobs.mjs'
import { connection } from './link.mjs'

process.umask(0o077)
const [family, run, digest, address, port, id, project] = process.argv.slice(2)
assert(isFamily(family))
assert(family !== 'duo' || id, 'Duo requires a pinned Nx preview job')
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
const build = id
  ? { family, run, digest, id, project }
  : { family, run, digest }
if (id) validateJob({ ...build, mode }, process.env.VX_LAB_KITS)
const lease = join(base, '.active')
const controller = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.on(signal, () => controller.abort())
mkdirSync(lease)
try {
  const shared = Boolean(id) && process.env.VX_LAB_SHARED === '1'
  const devices = JSON.parse(
    cli('xcrun', 'simctl', 'list', 'devices', '--json')
  ).devices
  checkCapacity(Object.values(devices).flat(), null, shared, () =>
    cli('memory_pressure', '-Q')
  )
  assert(
    !/^emulator-/m.test(cli('adb', 'devices')),
    'Another emulator is running'
  )
  const slots = checkProcessCapacity(family, cli, process.getuid())
  console.log('Available host process slots', slots)
  const work = mkdtempSync(join(base, 'live-' + family + '-'))
  const target = family === 'android' ? android : apple
  const result = await target({
    base,
    shared,
    build,
    mode,
    bridge,
    signal: controller.signal,
    hash,
    cli,
    bundle,
    work
  })
  const report = {
    ...result,
    ...(id ? { id } : {}),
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
  try {
    await bridge.control('/finish', report)
  } catch (error) {
    if (
      mode === 'verify' ||
      !id ||
      !['ECONNREFUSED', 'ECONNRESET'].includes(error.code)
    )
      throw error
  }
  console.log('Closed', family)
} finally {
  rmdirSync(lease)
}
