import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { selected } from '../native-kit/cohort.mjs'
import { apps, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { revision as pin } from '../native-kit/exact3-runtime.mjs'
import { compare, serializeReport } from './exact3-evidence.mjs'
import { checkIosProducts, matchIosProducts } from './ios-evidence.mjs'

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const schemes = ['ExactMacFirst', 'ExactMacSecond']

// vx-bot/NOTE: Keep Apple action receipts separate from GitHub runner identities.
export const includeIos = env => {
  assert(
    [undefined, '1'].includes(env.VX_XCODE_INCLUDE_IOS),
    'Set VX_XCODE_INCLUDE_IOS=1 or leave it unset'
  )
  return env.VX_XCODE_INCLUDE_IOS === '1'
}

export const cloudContext = env => {
  includeIos(env)
  assert.notEqual(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.CI_XCODE_CLOUD, 'TRUE')
  assert.equal(env.CI_START_CONDITION, 'manual')
  assert.equal(env.CI_PRODUCT_PLATFORM, 'macOS')
  assert.equal(env.CI_PRODUCT, 'ConnectedTodos')
  assert.match(env.CI_PRODUCT_ID, uuid)
  assert.equal(
    env.CI_PROJECT_FILE_PATH,
    join(
      env.CI_PRIMARY_REPOSITORY_PATH,
      'vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj'
    )
  )
  if (env.CI_BUNDLE_ID !== undefined)
    assert.equal(env.CI_BUNDLE_ID, apps.todos.id)
  assert.equal(env.CI_XCODEBUILD_ACTION, 'build')
  assert(schemes.includes(env.CI_XCODE_SCHEME))
  assert.match(env.CI_BUILD_ID, uuid)
  assert.match(env.CI_WORKFLOW_ID, uuid)
  assert.match(env.CI_COMMIT, /^[a-f0-9]{40}$/)
  assert.equal(env.CI_COMMIT, env.VX_REVIEWED_COMMIT)
  return {
    provider: 'xcode-cloud',
    product: env.CI_PRODUCT_ID.toLowerCase(),
    workflow: env.CI_WORKFLOW_ID,
    build: env.CI_BUILD_ID,
    scheme: env.CI_XCODE_SCHEME,
    commit: env.CI_COMMIT
  }
}

export const cloudAction = env => {
  assert.equal(env.CI_XCODEBUILD_EXIT_CODE, '0')
  return cloudContext(env)
}

// vx-bot/NOTE: The iOS worker runs before Xcode packages the Mac app. Bind its files to this exact action and compiler.
const checkDevice = (entry, ids, products) => {
  const { ios, action, reports } = entry
  assert(ios, 'Missing iOS report for ' + action.scheme)
  assert.deepEqual(Object.keys(ios).sort(), [
    'action',
    'compilations',
    'distributable',
    'kind',
    'products'
  ])
  assert.deepEqual(ios.action, action)
  assert.equal(ios.kind, 'unsigned-ios-pilots')
  assert.equal(ios.distributable, false)
  assert.deepEqual(Object.keys(ios.compilations).sort(), products.toSorted())
  checkIosProducts(ios.products, products)
  for (const product of products) {
    const id = ios.compilations[product]
    assert.match(
      id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    )
    assert(!ids.has(id), 'Repeated compilation ID')
    ids.add(id)
    const { hostArch, deviceSdk, ...shared } =
      ios.products[product].build.toolchain
    assert.equal(hostArch, 'arm64')
    assert(deviceSdk)
    assert.deepEqual(
      shared,
      reports[product].toolchain,
      'The Mac and iOS builds need the same toolchain'
    )
  }
}

// vx-bot/NOTE: Split long JSON lines for the Apple log export and checksum the original bytes.
export const lines = record => {
  const raw = serializeReport(record)
  const chunks = Buffer.from(raw)
    .toString('base64')
    .match(/.{1,512}/g)
  return [
    ...chunks.map((s, i) => 'VX_MAC_PART ' + i + ' ' + s),
    'VX_MAC_END ' + hash(raw)
  ]
}

export const decodeLog = text => {
  const blocks = []
  let end
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/\bVX_MAC_(PART|END) (.+)$/)
    if (!m) continue
    assert(!end, 'Duplicate or trailing receipt')
    if (m[1] === 'END') {
      end = m[2].trim()
      continue
    }
    const [n, piece, ...rest] = m[2].trim().split(' ')
    assert.equal(n, String(blocks.length), 'Missing or repeated log line')
    assert.equal(rest.length, 0)
    assert.match(piece, /^[A-Za-z0-9+/]{1,512}={0,2}$/)
    blocks.push(piece)
  }
  const encoded = blocks.join('')
  const bytes = Buffer.from(encoded, 'base64')
  assert.equal(bytes.toString('base64'), encoded)
  assert.equal(hash(bytes), end, 'Missing or changed Xcode Cloud report')
  const value = JSON.parse(bytes.toString())
  assert.equal(serializeReport(value), bytes.toString())
  return value
}

export const checkCloud = (env, pair) => {
  const {
    VX_REVIEWED_COMMIT: commit,
    VX_XCODE_PRODUCT_ID: product,
    VX_XCODE_BUILD_ID: build,
    VX_XCODE_WORKFLOW_ID: workflow
  } = env
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.match(product, uuid)
  assert.match(build, uuid)
  assert.match(workflow, uuid)
  assert.equal(pair.length, 2)
  const devices = includeIos(env)
  const products = selected(env)
  const ids = new Set()
  for (const [i, entry] of pair.entries()) {
    assert.deepEqual(entry.action, {
      provider: 'xcode-cloud',
      product: product.toLowerCase(),
      build,
      workflow,
      scheme: schemes[i],
      commit
    })
    assert.deepEqual(Object.keys(entry.reports).sort(), products.toSorted())
    for (const name of products) {
      const report = entry.reports[name]
      assert(!report.run && !report.rollback && !report.performance)
      assert.equal(report.toolchain.exact, pin)
      assert.equal(report.toolchain.node, 'v24.19.0')
      assert.match(report.toolchain.swift, /Target: arm64-apple-macosx/)
      assert.equal(report.toolchain.bun, '1.4.5')
      assert.match(report.toolchain.rust, /^rustc 1\.100\.1 /)
      assert.equal(report.toolchain.typescript, 'Version 7.0.2')
      assert.equal(report.toolchain.esbuild, '0.28.2')
      assert(report.buildId && report.symbolUuid)
      assert.deepEqual(report.toolchain, entry.reports.todos.toolchain)
      ids.add(report.buildId)
    }
    if (devices) checkDevice(entry, ids, products)
    else
      assert(
        !Object.hasOwn(entry, 'ios'),
        'Use the combined Apple verification target for these logs'
      )
  }
  assert.equal(
    ids.size,
    products.length * pair.length * (devices ? 2 : 1),
    'Expected distinct compilations for every product and platform'
  )
  const digests = {}
  for (const name of products)
    digests[name] = compare(
      name,
      commit,
      pair[0].reports[name],
      pair[1].reports[name]
    )
  const result = {
    provider: 'xcode-cloud',
    product,
    workflow,
    build,
    commit,
    digests
  }
  if (devices)
    result.iosDigests = matchIosProducts(
      pair[0].ios.products,
      pair[1].ios.products,
      products
    )
  return result
}

export const emit = env => {
  const action = cloudAction(env)
  const products = selected(env)
  const base = join(
    env.CI_PRIMARY_REPOSITORY_PATH,
    'vx/tools/native/xcode-cloud/.pilot'
  )
  const read = product => {
    const raw = readFileSync(join(base, product + '.json'), 'utf8')
    const item = JSON.parse(raw)
    assert.equal(raw, serializeReport(item))
    return item
  }
  const reports = {}
  for (const product of products) {
    const item = read(product)
    assert.equal(item.commit, action.commit)
    assert.equal(item.product, product)
    reports[product] = item
  }
  const app = join(
    env.CI_DERIVED_DATA_PATH,
    'Build/Products/Release/ConnectedTodos.app'
  )
  assert.deepEqual(
    manifest(app),
    reports.todos.payload,
    'Xcode changed the Exact application'
  )
  const entry = { action, reports }
  assert.equal(
    existsSync(join(base, 'ios.json')),
    includeIos(env),
    'iOS selection changed between pre-build and post-build'
  )
  if (includeIos(env)) {
    entry.ios = read('ios')
    checkDevice(
      entry,
      new Set(products.map(product => reports[product].buildId)),
      products
    )
  }
  return lines(entry)
}

if (import.meta.main) {
  const env = { ...process.env }
  const mode = process.argv[2]
  assert(
    process.argv.length <= 3 &&
      [undefined, 'emit', 'verify-apple'].includes(mode)
  )
  if (mode === 'verify-apple') env.VX_XCODE_INCLUDE_IOS ??= '1'
  if (mode === 'emit') {
    for (const line of emit(env)) console.log(line)
  } else {
    const logs = [env.VX_XCODE_FIRST_LOG, env.VX_XCODE_SECOND_LOG]
    const pair = logs.map(file => decodeLog(readFileSync(file, 'utf8')))
    console.log(serializeReport(checkCloud(env, pair)))
  }
}
