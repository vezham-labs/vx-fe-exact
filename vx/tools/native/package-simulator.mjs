import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  copyBundle,
  head,
  packageBundle,
  verifyBundle
} from './simulator-tools.mjs'
import { fingerprint } from './simulator.mjs'

const [project, appPath, suitePath, output] = process.argv.slice(2)
assert.match(project, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-native$/)
const app = resolve(appPath)
const source = resolve('apps', project)
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const manifest = read(join(source, 'app.json'))
const receipt = read(join(app, 'receipt.json'))
const launcher = readFileSync(join(source, 'exact2.mjs'), 'utf8')
const exact = launcher.match(/^const commit = "([0-9a-f]{40})";/m)?.[1]
assert(
  exact && process.env.EXACT && exact === head(process.env.EXACT),
  'Unexpected Exact revision'
)
assert.equal(receipt.platform, 'ios-simulator')
assert.equal(receipt.build.trust, 'development')
assert.equal(
  receipt.development,
  null,
  'Do not distribute a build tied to a dev server'
)
assert.equal(receipt.app.id, manifest.app.id)
assert.equal(manifest.id, manifest.app.id)
assert(read(suitePath).tests.length)
verifyBundle(app)

const meta = {
  project,
  commit: head(process.cwd()),
  exact,
  bundle: receipt.app.id,
  target: receipt.target,
  toolchain: receipt.toolchain,
  run: process.env.GITHUB_RUN_ID || null,
  attempt: process.env.GITHUB_RUN_ATTEMPT || null
}
const work = mkdtempSync(join(tmpdir(), 'vx-ios-'))
try {
  const kit = join(work, project)
  mkdirSync(kit)
  copyBundle(app, join(kit, 'Simulator.app'))
  copyFileSync(suitePath, join(kit, 'suite.json'))
  copyFileSync(
    fileURLToPath(new URL('./simulator.mjs', import.meta.url)),
    join(kit, 'simulator.mjs')
  )
  meta.fingerprint = fingerprint(kit)
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      'fingerprint=' + meta.fingerprint + '\n'
    )
  writeFileSync(join(kit, 'build.json'), JSON.stringify(meta, null, 2) + '\n')
  mkdirSync(output, { recursive: true })
  const zip = resolve(output, project + '.zip')
  packageBundle(kit, zip)
  const digest = createHash('sha256').update(readFileSync(zip)).digest('hex')
  writeFileSync(zip + '.sha256', digest + '  ' + project + '.zip\n')
  console.log(JSON.stringify({ ...meta, sha256: digest }, null, 2))
} finally {
  rmSync(work, { recursive: true, force: true })
}
