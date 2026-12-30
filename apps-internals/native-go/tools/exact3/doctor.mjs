import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'

import {
  compatibilityId,
  nativeCli,
  protocol,
  revision
} from '../../../../vx/tools/native/exact3-runtime.mjs'
import { kitRevision } from '../../../../vx/tools/release/exact3-kit.mjs'
import { bundle, exact } from './android-probe.mjs'
import { macCatalog } from './projects.mjs'
import { builtins, productDefinition, validateRegistry } from './registry.mjs'

const root = resolve(import.meta.dirname, '../../../..')
const read = file => readFileSync(join(root, file), 'utf8')
const hosts = 'apps-internals/native-go/tools/exact3/'

export const checkWorkflow = source => {
  const workflow = parse(source)
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  let checked = 0
  for (const job of Object.values(workflow.jobs)) {
    if (job.permissions) assert.deepEqual(job.permissions, { contents: 'read' })
    for (const step of job.steps ?? []) {
      if (!step.uses) continue
      assert.match(step.uses, /@[0-9a-f]{40}$/, 'Pin each external action')
      if (!step.uses.startsWith('actions/checkout@')) continue
      assert.equal(
        step.with?.['persist-credentials'],
        false,
        'Disable persisted checkout credentials'
      )
      if (step.with.repository === 'expo/exact') {
        assert.equal(step.with.ref, revision, 'Unexpected Exact revision')
        checked++
      }
    }
  }
  return checked
}

export const compatibility = () => {
  assert.equal(bundle, compatibilityId)
  assert.equal(exact, revision)
  assert.equal(kitRevision, revision)
  for (const [file, expression] of [
    ['Preview.swift', 'next.version == '],
    ['IosPreview.swift', 'item.version == '],
    ['VxPreview.kt', 'packet.get("version") == ']
  ]) {
    const body = read(hosts + file)
    assert(
      body.includes('"' + revision + '"') &&
        body.includes('"' + compatibilityId + '"'),
      file + ' drifted'
    )
    assert.equal(
      body.split(expression)[1]?.match(/^\d+/)?.[0],
      String(protocol),
      file + ' protocol drifted'
    )
  }
  assert(
    read('vx/tools/native/xcode-cloud/ci_scripts/ci_pre_xcodebuild.sh')
      .split('\n')
      .includes('revision=' + revision)
  )
  const dir = '.github/workflows'
  const workflows = readdirSync(join(root, dir)).filter(name =>
    /^exact3-.*\.yml$/.test(name)
  )
  const pins = workflows.filter(name => checkWorkflow(read(join(dir, name))))
  for (const name of [
    'native-go',
    'native-go-ios',
    'mobile-lab',
    'android-sample',
    'ios-sample',
    'mac-sample',
    'notes-rollback'
  ])
    assert(
      pins.includes('exact3-' + name + '.yml'),
      'Missing pinned Exact checkout for ' + name
    )
  return {
    revision,
    protocol,
    compatibilityId,
    workflows: workflows.length,
    checkouts: pins.length
  }
}

if (import.meta.main) {
  const report = compatibility()
  const folder = process.env.EXACT3 || resolve(root, '../exact3')
  const actual = execFileSync('git', ['-C', folder, 'rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  assert.equal(actual, revision, 'Use the pinned engine')
  const pkg = 'node_modules/@vx-cli/native/'
  const cli = JSON.parse(read(pkg + 'package.json'))
  assert.equal(cli.name, '@vx-cli/native')
  assert.equal(cli.version, nativeCli, 'Check the Vx Native CLI version')
  const { generators } = JSON.parse(read(pkg + 'generators.json'))
  for (const key of ['application', 'register', 'migrate'])
    assert(generators[key]?.factory, 'Missing CLI generator ' + key)
  const catalog = macCatalog()
  const rows = validateRegistry(
    [...builtins, ...catalog.keys].map(key =>
      productDefinition(catalog.path(key), key)
    )
  )
  const dependencies = JSON.parse(read('apps-internals/native-go/package.json'))
    .nx.implicitDependencies
  for (const row of rows) {
    const target = row.name + '-native'
    assert(
      dependencies.includes(target) && !dependencies.includes('!' + target),
      'Run @vx-cli/native:register for ' + target
    )
  }
  for (const key of catalog.keys) catalog.read(key)
  // vx-bot/NOTE: Print allowlisted diagnostic fields only. Never dump environment or source.
  console.log(
    JSON.stringify(
      {
        ...report,
        node: process.versions.node,
        cli: nativeCli,
        products: rows.map(
          ({
            name,
            applicationId,
            androidApplicationId,
            preview,
            capabilities
          }) => ({
            name,
            applicationId,
            androidApplicationId,
            preview,
            capabilities
          })
        )
      },
      null,
      2
    )
  )
}
