import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

import { digest, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'
import { sample, webProducts, webProofDigest } from './pilot-sample.mjs'
import { slots, verifyWeb } from './web-evidence.mjs'

const root = resolve(import.meta.dirname, '../../..')
const command = (program, ...args) =>
  execFileSync(program, args, { cwd: root, encoding: 'utf8' }).trim()
const tracked = commit => {
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.equal(
    command('git', 'rev-parse', 'HEAD'),
    commit,
    'Build the reviewed revision'
  )
  assert.equal(
    command('git', 'status', '--porcelain'),
    '',
    'Expected a clean web checkout'
  )
}

export const requireFreshWeb = (dir, env) => {
  for (const name of ['V_APP_ID', 'V_APP_NAME', 'V_APP_VER'])
    assert(
      !Object.hasOwn(env, name),
      'Remove inherited ' + name + ' before building the web pilots'
    )
  for (const app of webProducts) {
    for (const path of ['.output', '.nitro', 'out-tsc', 'dist']) {
      const out = join(dir, 'apps', app, path)
      assert(
        !lstatSync(out, { throwIfNoEntry: false }),
        'Expected a fresh checkout without ' + out
      )
    }
  }
}

const inputs = () => {
  const pro = join(root, 'node_modules/@vezham/react-pro-v3')
  const lock = digest(join(root, 'pnpm-lock.yaml'))
  const installed = digest(join(root, 'node_modules/.pnpm/lock.yaml'))
  return {
    lock,
    installed,
    host: process.platform + '-' + process.arch,
    rootManifest: digest(join(root, 'package.json')),
    workspace: digest(join(root, 'pnpm-workspace.yaml')),
    proManifest: digest(join(pro, 'package.json')),
    proDist: hash(JSON.stringify(manifest(join(pro, 'dist'))))
  }
}

const build = (commit, slot, file) => {
  assert(slots.includes(slot))
  assert(
    isAbsolute(file) && !lstatSync(file, { throwIfNoEntry: false }),
    'Use a new absolute report path'
  )
  const run =
    process.env.GITHUB_ACTIONS === 'true'
      ? runInfo(process.env, slot, commit)
      : undefined
  tracked(commit)
  requireFreshWeb(root, process.env)
  const expected = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8')
  ).packageManager
  assert.equal('pnpm@' + command('pnpm', '--version'), expected)
  const before = inputs()
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    V_IS_DEBUG: 'false',
    RAYON_NUM_THREADS: '1',
    NX_DAEMON: 'false',
    NX_NO_CLOUD: 'true'
  }
  const nx = target =>
    execFileSync(
      'pnpm',
      [
        'nx',
        'run-many',
        '-t',
        target,
        '-p',
        webProducts.join(','),
        '--parallel=1',
        '--skipNxCache',
        '--outputStyle=static'
      ],
      { cwd: root, env, stdio: 'inherit' }
    )
  const buildId = randomUUID()
  nx('typecheck')
  nx('build')
  tracked(commit)
  assert.deepEqual(
    inputs(),
    before,
    'Installed web inputs changed during compilation'
  )
  const report = { ...sample('web'), slot, buildId }
  Object.assign(report.dependencies, before)
  report.digest = webProofDigest(report)
  if (run) report.run = run
  verifyWeb(report, commit, slot)
  writeFileSync(file, serializeReport(report), { flag: 'wx', mode: 0o600 })
  console.log(slot, 'web build', buildId, report.digest)
  if (run)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      'digest=' + report.digest + '\nreport=' + JSON.stringify(report) + '\n'
    )
}

if (import.meta.main) build(...process.argv.slice(2))
