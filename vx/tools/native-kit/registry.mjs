import assert from 'node:assert/strict'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { isProduct, location } from './catalog.mjs'
import { compatibilityId, protocol, revision } from './exact3-runtime.mjs'

// vx-bot/NOTE: The SDK range tracks supported Exact API generations. The engine itself is pinned.
const sdk = 3
export const platforms = Object.freeze(['web', 'macos', 'ios', 'android'])
const policy = new Map([
  [
    'todos',
    {
      id: 'app.vezham.todos.exact3.connected',
      adapter: 'workspace',
      capabilities: ['storage', 'network', 'identity'],
      packages: ['local/todo-store']
    }
  ],
  [
    'notes',
    {
      id: 'app.vezham.notes.exact3',
      adapter: 'notebook',
      capabilities: ['storage'],
      packages: ['local/notebook', 'local/note-preview']
    }
  ]
])
export const builtins = Object.freeze([...policy.keys()])
export const indexPath = 'apps-internals/native-go/exact3-projects.json'
const manifestFile = path => {
  assert.equal(realpathSync(path), path, 'Refusing linked project files')
  const stat = lstatSync(path)
  assert(stat.isFile() && stat.size <= 65536, 'Invalid project manifest')
  return JSON.parse(readFileSync(path, 'utf8'))
}

const fields = (value, keys, context) => {
  assert(
    value && Object.getPrototypeOf(value) === Object.prototype,
    'Expected ' + context
  )
  assert.deepEqual(
    Object.keys(value).sort(),
    keys.slice().sort(),
    'Unsupported ' + context
  )
}
const release = (value, definition) => {
  fields(value, ['channel', 'approved', 'rollback'], 'release record')
  assert(
    ['internal', 'candidate'].includes(value.channel),
    'Unsupported channel'
  )
  for (const label of ['approved', 'rollback']) {
    const record = value[label]
    if (record === null) continue
    fields(record, ['commit', 'artifacts'], label + ' build')
    assert.match(record.commit, /^(?!0{40}$)[a-f0-9]{40}$/)
    fields(record.artifacts, platforms, label + ' artifacts')
    for (const target of platforms) {
      const entry = record.artifacts[target]
      fields(entry, ['id', 'sha256'], target + ' artifact')
      assert.equal(
        entry.id,
        target === 'android'
          ? definition.androidApplicationId
          : definition.applicationId,
        'Release identity mismatch'
      )
      assert.match(entry.sha256, /^(?!0{64}$)[a-f0-9]{64}$/)
    }
  }
  assert(
    !value.rollback || value.approved,
    'Cannot have rollback without approval'
  )
  if (value.channel === 'candidate')
    assert(
      value.rollback && value.approved,
      'Candidate needs approved and rollback builds'
    )
  if (value.rollback)
    assert.notEqual(
      value.approved.commit,
      value.rollback.commit,
      'Rollback must identify a different revision'
    )
}

const defaults = {
  owner: 'unassigned',
  adapter: 'isolated',
  sdk: { min: sdk, max: sdk },
  grants: [],
  runtimeGrants: [],
  release: { channel: 'internal', approved: null, rollback: null }
}
export const productDefinition = (root, name) => {
  assert(isProduct(name) && !name.endsWith('-native'), 'Invalid project name')
  const definition = manifestFile(join(root, 'vezham.json'))
  const adapter = policy.get(name)
  const app = manifestFile(
    join(
      root,
      'exact3',
      ...(adapter?.adapter === 'workspace' ? ['connected'] : []),
      'app.json'
    )
  )
  const applicationId = app.app.id
  assert(
    typeof applicationId === 'string' &&
      applicationId.length <= 255 &&
      /^[A-Za-z][A-Za-z0-9-]*(?:[.][A-Za-z][A-Za-z0-9-]*)+$/.test(
        applicationId
      ),
    'Invalid application ID'
  )
  const androidApplicationId = applicationId.replaceAll('-', '_')
  fields(app.app, ['name', 'id'], 'application identity')
  if (adapter) {
    assert.equal(applicationId, adapter.id, 'Unexpected adapter ID for ' + name)
    fields(app, ['app', 'host', 'name', 'packages'], 'connected host')
    fields(app.host, ['web', 'macos'], 'connected targets')
    assert.deepEqual(
      app.packages,
      adapter.packages,
      'Unsupported local provider'
    )
  } else {
    fields(app, ['app', 'host', 'name'], 'offline application')
    assert.equal(
      app.host.android.applicationId,
      androidApplicationId,
      'Android ID drift'
    )
    fields(app.host, platforms, 'offline hosts')
    assert.deepEqual(app.host.ios, {
      minimumOS: '17.0',
      deviceFamily: ['iphone', 'ipad']
    })
    assert.deepEqual(app.host.android, {
      applicationId: androidApplicationId,
      minSdkVersion: 31
    })
  }
  assert.deepEqual(app.host.web, {})
  assert.deepEqual(
    app.host.macos,
    {
      minimumOS: '14.0',
      window:
        adapter?.adapter === 'workspace'
          ? { width: 780, height: 640 }
          : { width: 900, height: 700 }
    },
    'Unsupported Mac host configuration'
  )
  // vx-bot/NOTE: Only the reviewed offline CRM identity can opt into device drafts.
  // Generated apps and the connected lab cannot claim this adapter through JSON.
  const localDrafts =
    name === 'crm' &&
    applicationId === 'app.vezham.crm' &&
    definition.schema === 2
  const expected = {
    name,
    shared: '@vx/' + name,
    runtime: 'exact3',
    applicationId,
    androidApplicationId,
    preview: adapter ? 'adapter' : 'isolated',
    capabilities: adapter?.capabilities ?? (localDrafts ? ['storage'] : [])
  }
  // vx-bot/NOTE: Older generated records with schema 1 may only create isolated, unapproved projects.
  if (definition.schema === 1 && !adapter) {
    assert.deepEqual(
      definition,
      { schema: 1, ...expected },
      'Unsupported generated manifest'
    )
    return definition
  }
  const { owner, sdk: range, release: record } = definition
  assert.deepEqual(
    definition,
    {
      schema: 2,
      ...expected,
      owner,
      sdk: range,
      adapter: adapter?.adapter ?? (localDrafts ? 'local-drafts' : 'isolated'),
      grants:
        adapter?.adapter === 'workspace'
          ? ['auth.redirect']
          : localDrafts
            ? ['storage.persist']
            : [],
      runtimeGrants: adapter?.adapter === 'workspace' ? ['clock'] : [],
      release: record
    },
    'Unsupported capabilities, identity or manifest for ' + name
  )
  assert(isProduct(owner) && owner !== 'unassigned', 'Expected a team owner')
  fields(range, ['min', 'max'], 'SDK range')
  assert(
    Number.isSafeInteger(range.min) &&
      Number.isSafeInteger(range.max) &&
      range.min > 0 &&
      range.min <= sdk &&
      range.max >= sdk,
    'Incompatible SDK range'
  )
  release(record, definition)
  return definition
}

const reserved = [
  compatibilityId,
  'app.vezham.todos.exact3',
  'app.vezham.crm.exact3.lab',
  'app.vezham.native.go',
  'app.vezham.todos',
  'app.vezham.todos.lab',
  'app.vezham.notes',
  'app.vezham.reminders',
  'app.vezham.reminders.lab',
  ...Array.from(policy.values(), adapter => adapter.id)
]
export const validateRegistry = rows => {
  const names = new Set()
  const apple = new Set(reserved)
  const android = new Set(reserved)
  for (const row of rows) {
    assert(!names.has(row.name), 'Duplicate product name')
    names.add(row.name)
    const adapter = policy.get(row.name)
    for (const [known, value] of [
      [apple, row.applicationId],
      [android, row.androidApplicationId]
    ]) {
      if (adapter) {
        assert.equal(value, adapter.id, 'Unexpected adapter ID for ' + row.name)
        continue
      }
      const id = value.toLowerCase()
      assert(!known.has(id), 'Duplicate or reserved application ID: ' + id)
      known.add(id)
    }
  }
  return rows
}

export const projects = rows => {
  assert(
    Array.isArray(rows) && rows.length + builtins.length <= 128,
    'Invalid Mac preview list'
  )
  const result = new Map()
  for (const row of rows) {
    const { key, category, directory } = row
    assert.deepEqual(row, { key, category, directory })
    assert.equal(typeof directory, 'string')
    assert.equal(typeof category, 'string')
    const { path, offset } = location(key, category, directory)
    assert(
      !key.endsWith('-native') && ![...builtins, 'quit', 'retry'].includes(key),
      'Reserved preview name'
    )
    assert(!result.has(key), 'Duplicate Mac preview')
    result.set(key, { path, offset, category })
  }
  return result
}

// vx-bot/NOTE: The CLI-maintained index only locates generated apps. All build policy comes from
// vx-bot/NOTE: each checked manifest. Resolve the whole set before applying any selection.
export const registry = workspace => {
  const entries = projects(manifestFile(join(workspace, indexPath)))
  const rows = [...builtins, ...entries.keys()].map(name => {
    const path = entries.get(name)?.path ?? location(name).path
    const row = productDefinition(join(workspace, path), name)
    return {
      ...(row.schema === 1 ? structuredClone(defaults) : {}),
      ...row,
      path,
      project: name + '-native'
    }
  })
  return validateRegistry(rows)
}

export const resolveProduct = (workspace, name) => {
  const row = registry(workspace).find(row => row.name === name)
  assert(row, 'Unregistered native project: ' + name)
  return row
}

export const buildAdapter = (row, platform, mode = 'check') => {
  assert(platforms.includes(platform), 'Unsupported platform')
  assert(
    ['check', 'preview', 'account', 'deployment'].includes(mode),
    'Unsupported build mode'
  )
  const preview = mode === 'preview'
  const standalone = mode === 'account' || mode === 'deployment'
  if (standalone)
    assert(
      row.adapter === 'workspace' &&
        platform !== 'web' &&
        (mode === 'deployment' || platform !== 'android'),
      'Unsupported sign-in adapter'
    )
  const workspace = row.adapter === 'workspace' && !preview
  const signed = standalone && platform !== 'android'
  const localDrafts = !preview && row.adapter === 'local-drafts'
  const grants =
    localDrafts || (mode === 'deployment' && signed) ? row.grants : []
  const capabilities = preview ? [] : row.capabilities
  return {
    identity: workspace ? (standalone ? 'oidc' : 'fixture') : 'none',
    storage: localDrafts
      ? 'settings'
      : capabilities.includes('storage')
        ? platform === 'web'
          ? 'browser'
          : 'sqlite'
        : 'memory',
    transport: workspace ? (standalone ? 'https' : 'loopback') : 'none',
    environment: preview
      ? 'preview'
      : standalone
        ? mode === 'deployment'
          ? 'deployment'
          : 'account'
        : 'lab',
    applicationId: preview
      ? compatibilityId
      : platform === 'android'
        ? row.androidApplicationId
        : row.applicationId,
    capabilities,
    runtimeGrants: preview ? [] : row.runtimeGrants,
    grants
  }
}
export const buildPlan = (rows, { product, platform } = {}) => {
  if (product !== undefined)
    assert(
      rows.some(row => row.name === product),
      'Unknown product'
    )
  if (platform !== undefined)
    assert(platforms.includes(platform), 'Unknown platform')
  const include = []
  for (const row of validateRegistry(rows)) {
    if (product !== undefined && row.name !== product) continue
    for (const target of platform ? [platform] : platforms) {
      const adapter = buildAdapter(row, target)
      include.push({
        product: row.name,
        project: row.project,
        platform: target,
        target: target === 'macos' ? 'check-native' : 'check-' + target,
        adapter: row.adapter,
        applicationId: adapter.applicationId
      })
    }
  }
  assert(include.length, 'No product jobs')
  return { include }
}

export const releaseRecord = row => ({
  product: row.name,
  owner: row.owner,
  sdk: row.sdk,
  engine: revision,
  protocol,
  preview: row.preview,
  applicationId: row.applicationId,
  androidApplicationId: row.androidApplicationId,
  adapter: row.adapter,
  capabilities: row.capabilities,
  grants: row.grants,
  runtimeGrants: row.runtimeGrants,
  deployment:
    row.adapter === 'workspace'
      ? Object.fromEntries(
          platforms
            .filter(target => target !== 'web')
            .map(target => [target, buildAdapter(row, target, 'deployment')])
        )
      : null,
  platforms: Object.fromEntries(
    platforms.map(target => [target, buildAdapter(row, target)])
  ),
  ...row.release
})
