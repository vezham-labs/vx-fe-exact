import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { hash, manifest, releaseApps } from '../native-kit/exact3-payload.mjs'
import {
  hostView,
  stageConnected,
  stageCrm,
  stageNotes
} from '../native-kit/exact3-stage.mjs'

const root = resolve(import.meta.dirname, '../../..')
export const earlier = Object.freeze({
  todos: 'fbbe3428c0c0b0819ad08b382ce7b969d2e13c41',
  notes: 'b4b17a26d8a3fda28b0e9bf0555154224128d9dc',
  crm: '277d5f36d5ff8593be9b85f4bc983fb23944b451'
})
// vx-bot/NOTE: Run historical views with the reviewed host bindings. Never execute an old build script or download an unpinned source.
const files = {
  todos: [
    [
      'apps/todos-native/exact3/connected/app.contract',
      '7204389449f7f738835f34260e5b11318e1b289f2804c25ac7b5756708218a99'
    ],
    [
      'apps/todos-native/exact3/connected/app.ts',
      'f9c1603e0180321b6c375a86d3233d611cbdde9be260be5604566a042fd865a3'
    ]
  ],
  notes: [
    [
      'apps/notes-native/exact3/app.contract',
      '1a3ccac3df2470aaed9eb7cd11b10ba2cba413b58747490dfaa6cece82f7c28d'
    ],
    [
      'packages/vx/native/exact3/index.contract',
      'a6c7eb6781c46f45e69203ef55fb930d0a8dd8218de5a296926c4cd15db5dceb'
    ]
  ],
  crm: [
    [
      'apps/crm-native/exact3/app.contract',
      'd6b813bbffbc356ff1737ce2c4284b455be2907ac0bf6993cb571754d50364c7'
    ],
    [
      'apps/crm-native/exact3/app.ts',
      'c6e8bd570836cccf0006858e22c3aff33bd78360bcceeed7faf32eab2ff60ecd'
    ]
  ]
}
export const restoreInputs = (product, read) => {
  assert(Object.hasOwn(files, product))
  const commit = earlier[product]
  return files[product].map(([file, sha]) => {
    const bytes = read(commit, file)
    assert.equal(hash(bytes), sha, 'Unexpected previous input ' + file)
    return bytes.toString('utf8')
  })
}
const readInput = (commit, file) => {
  const opts = {
    cwd: root,
    maxBuffer: 256 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  }
  try {
    return execFileSync('git', ['show', commit + ':' + file], opts)
  } catch (error) {
    if (
      process.env.CI_XCODE_CLOUD !== 'TRUE' &&
      process.env.GITHUB_REPOSITORY !== 'vezham-labs/vx-native-builds'
    )
      throw error
    return execFileSync(
      'curl',
      [
        '-q',
        '--fail',
        '--silent',
        '--show-error',
        '--proto',
        '=https',
        '--retry',
        '3',
        '--max-time',
        '30',
        'https://raw.githubusercontent.com/vezham-labs/vx-fe-exact/' +
          commit +
          '/' +
          file
      ],
      opts
    )
  }
}
export const stageRecovery = (
  dir,
  product,
  target,
  version,
  env = process.env
) => {
  assert(Object.hasOwn(earlier, product))
  assert(
    ['macos', 'ios', 'android'].includes(target) ||
      (target === 'web' && product !== 'crm')
  )
  assert(['previous', 'current'].includes(version))
  // vx-bot/NOTE: Notes needs the same resolved esbuild path as the Exact CLI on web.
  if (product === 'notes') stageNotes(dir, target, env)
  else if (product === 'todos') stageConnected(dir, target)
  else stageCrm(dir, target)
  const id = JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8')).app.id
  assert.equal(id, releaseApps[product].id)
  const path = join(dir, 'app.contract')
  if (version === 'previous') {
    const [view, extra] = restoreInputs(product, readInput)
    writeFileSync(
      path,
      target === 'web' ? hostView(view, product, target) : view
    )
    if (product === 'notes') {
      writeFileSync(join(dir, 'ui.contract'), extra)
      unlinkSync(join(dir, 'controls.contract'))
    } else {
      const adapter = extra
        .replaceAll("from '@vx/crm'", "from './rules/index'")
        .replaceAll("from '@vx/todos/connected'", "from './connected'")
        .replaceAll("from '@vx/todos/workspace'", "from './workspace'")
      assert(!adapter.includes('@vx/'))
      writeFileSync(join(dir, 'app.ts'), adapter)
    }
  }
  if (product === 'crm') {
    const view = readFileSync(path, 'utf8')
    assert.equal(
      (view.match(/\bpersist\b/g) || []).length,
      version === 'current' ? 2 : 0
    )
  }
  return manifest(dir)
}
