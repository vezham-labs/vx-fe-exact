import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { webIdentity, webPayload } from './web-payload.mjs'

const names = ['todos', 'notes']
export const webProducts = [...names, 'crm']
// vx-bot/NOTE: The startup benchmark only compares clients with matching Exact 3 editors.
const selected = (platform, startupOnly) =>
  platform === 'web' && !startupOnly ? webProducts : names
const targets = {
  ios: 'aarch64-apple-ios-sim',
  macos: 'aarch64-apple-darwin',
  android: 'aarch64-linux-android'
}
const hash = body => createHash('sha256').update(body).digest('hex')
const digest = file => hash(readFileSync(file))
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const head = path =>
  execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path,
    encoding: 'utf8'
  }).trim()
const root = resolve(import.meta.dirname, '../../..')

export const proofDigest = (
  { platform, commit, dependencies, products },
  { startupOnly = false } = {}
) => {
  assert(Object.hasOwn(targets, platform) || platform === 'web')
  assert.match(commit, /^[a-f0-9]{40}$/)
  const expected = selected(platform, startupOnly)
  assert.deepEqual(Object.keys(products).sort(), expected.toSorted())
  const rows = expected.map(name => {
    const { normalized, files } = products[name]
    assert.match(normalized, /^[a-f0-9]{64}$/)
    assert(Number.isSafeInteger(files) && files > 0)
    return [name, normalized, files]
  })
  const tools = Object.entries(dependencies).sort(([a], [b]) =>
    a.localeCompare(b)
  )
  assert(
    tools.length > 0 &&
      tools.every(([, value]) => typeof value === 'string' && value.length > 0)
  )
  return hash(JSON.stringify([1, platform, commit, tools, rows]))
}

export const measurePlan = (out, product) => {
  assert(names.includes(product))
  const info = json(join(out, 'app.module.json'))
  assert.equal(info.appId, 'app.vezham.' + product)
  assert.equal(
    info.grants,
    product === 'notes' ? 'sqlite.open app:/data/notes.db' : ''
  )
  assert.equal(info.backendOrigin, null)
  const files = Object.fromEntries(
    ['app.plan', 'app.hbc', 'app.js', 'app.module.json'].map(file => [
      file,
      digest(join(out, file))
    ])
  )
  assert.equal(info.plan.sha256, files['app.plan'])
  assert.equal(info.module.sha256, files['app.hbc'])
  assert.equal(info.web.sha256, files['app.js'])
  return { files: 4, normalized: hash(JSON.stringify(files)), digests: files }
}

const nativeSample = (platform, dependencies, products) => {
  assert(Object.hasOwn(targets, platform))
  const exact = realpathSync(process.env.EXACT)
  const baker = realpathSync(process.env.VX_PROOF_BAKER)
  const pin = json(join(root, 'vx/tools/native/ios-projects.json'))[
    'todos-native'
  ].exact
  assert.equal(head(exact), pin)
  dependencies.exact = pin
  for (const file of ['bun.lock', 'Cargo.lock', 'rust-toolchain.toml'])
    dependencies[file] = digest(join(exact, file))
  const scratch = mkdtempSync(join(tmpdir(), 'vx-app-proof-'))
  try {
    for (const name of names) {
      const app = join(root, 'apps', name + '-native')
      const launcher = readFileSync(join(app, 'exact2.mjs'), 'utf8')
      assert(launcher.includes('const commit = "' + pin + '";'))
      const out = join(scratch, name)
      execFileSync(
        baker,
        [
          app,
          '--out',
          out,
          '--platform',
          platform,
          '--target',
          targets[platform]
        ],
        {
          cwd: app,
          stdio: ['ignore', 'ignore', 'inherit'],
          timeout: 120000
        }
      )
      products[name] = measurePlan(out, name)
      dependencies[name + 'Manifest'] = digest(join(app, 'app.json'))
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

export const sample = (platform, { startupOnly = false } = {}) => {
  assert(platform === 'web' || Object.hasOwn(targets, platform))
  const commit = head(root)
  if (process.env.GITHUB_ACTIONS === 'true') {
    assert.equal(process.env.GITHUB_SHA, commit)
    assert.equal(process.env.GITHUB_REPOSITORY, 'vezham-labs/vx-fe-exact')
    assert.equal(process.env.GITHUB_REF, 'refs/heads/timeline')
  }
  const dependencies = {
    node: process.version,
    pnpm: json(join(root, 'package.json')).packageManager,
    lock: digest(join(root, 'pnpm-lock.yaml'))
  }
  const products = {}
  if (platform === 'web') {
    dependencies.installed = digest(join(root, 'node_modules/.pnpm/lock.yaml'))
    for (const name of selected(platform, startupOnly)) {
      const config = join(root, 'apps', name, 'vx.app.yaml')
      const expected = webIdentity(config)
      assert.equal(expected, 'vezham-' + name)
      const { raw, normalized, files } = webPayload(
        join(root, 'apps', name, '.output/public'),
        expected
      )
      dependencies[name + 'Config'] = digest(config)
      products[name] = { raw, normalized, files: files.length }
      dependencies[name + 'Manifest'] = digest(
        join(root, 'apps', name, 'package.json')
      )
    }
  } else nativeSample(platform, dependencies, products)
  const result = { platform, commit, dependencies, products }
  return { ...result, digest: proofDigest(result, { startupOnly }) }
}

if (import.meta.main) {
  const report = sample(process.argv[2])
  console.log(JSON.stringify(report, null, 2))
  if (process.env.GITHUB_ACTIONS === 'true') {
    appendFileSync(process.env.GITHUB_OUTPUT, 'digest=' + report.digest + '\n')
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      '### ' +
        report.platform +
        ' payload comparison\n\n```json\n' +
        JSON.stringify(report, null, 2) +
        '\n```\n'
    )
  }
}
