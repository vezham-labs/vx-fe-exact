import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { webIdentity, webPayload } from '../native-kit/web-payload.mjs'

const names = ['todos', 'notes']
export const webProducts = [...names, 'crm']
// vx-bot/NOTE: The startup benchmark only compares clients with matching Exact 3 editors.
const selected = startupOnly => (startupOnly ? names : webProducts)
const hash = body => createHash('sha256').update(body).digest('hex')
const digest = file => hash(readFileSync(file))
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const head = path =>
  execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path,
    encoding: 'utf8'
  }).trim()
const root = resolve(import.meta.dirname, '../../..')

export const webProofDigest = (
  { platform, commit, dependencies, products },
  { startupOnly = false } = {}
) => {
  assert.equal(platform, 'web')
  assert.match(commit, /^[a-f0-9]{40}$/)
  const expected = selected(startupOnly)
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

export const sample = (platform, { startupOnly = false } = {}) => {
  assert.equal(platform, 'web')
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
  dependencies.installed = digest(join(root, 'node_modules/.pnpm/lock.yaml'))
  for (const name of selected(startupOnly)) {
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
  const result = { platform, commit, dependencies, products }
  return { ...result, digest: webProofDigest(result, { startupOnly }) }
}
