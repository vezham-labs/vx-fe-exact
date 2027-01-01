import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'

import { stageLab } from '../../../apps/crm-native/lab/stage.mjs'
import { builtins } from '../../../vx/tools/native-kit/registry.mjs'
import { macCatalog } from './exact3/projects.mjs'

const root = resolve(import.meta.dirname, '../../..')
const text = path => readFileSync(path, 'utf8')

test('each staged Contract dependency matches a real view or local Exact module', () => {
  const catalog = macCatalog()
  for (const key of [...builtins, ...catalog.keys]) {
    const dir = catalog.path(key)
    const pkg = JSON.parse(text(join(dir, 'package.json')))
    const src = join(dir, 'exact3')
    const files = readdirSync(src, { recursive: true })
    const controls = files.some(
      f =>
        f.endsWith('.contract') &&
        /from\s+['"]\.\/ui\.contract['"]/.test(text(join(src, f)))
    )
    assert.equal(
      pkg.dependencies?.['@vx/native'] === 'workspace:*',
      controls,
      key
    )
    for (const f of files.filter(name => name.endsWith('.ts'))) {
      const path = join(src, f)
      for (const [, name] of text(path).matchAll(
        /from\s+['"]local\/([^'"]+)['"]/g
      )) {
        assert.match(name, /^[a-z][a-z0-9-]*$/)
        assert(
          statSync(
            join(dirname(path), 'modules', name, 'module.contract')
          ).isFile(),
          f
        )
      }
    }
  }
})

for (const key of ['crm', 'playground'])
  test(
    key + ' lab kit resolves all test imports without a developer checkout',
    async t => {
      const kit = mkdtempSync(join(tmpdir(), 'vx-portable-lab-'))
      t.after(() => rmSync(kit, { recursive: true, force: true }))
      assert.throws(() => stageLab(kit, undefined, '../other'))
      stageLab(kit, undefined, key)
      const observer = text(
        join(kit, 'vx/tools/native/ios-draft/Observe.swift')
      )
      assert.equal(observer.includes('VX_PLAYGROUND '), key === 'playground')
      for (const host of ['ios', 'android']) {
        const lab = await import(
          join(kit, 'apps', key + '-native', 'lab', host + '.mjs')
        )
        await assert.rejects(
          lab.exercise({ status: { project: 'other', generation: 1 } }),
          assert.AssertionError
        )
      }
      const files = new Set(readdirSync(kit, { recursive: true }))
      for (const file of files) {
        if (!file.endsWith('.mjs')) continue
        const path = join(kit, file)
        for (const [, spec] of text(path).matchAll(
          /(?:from\s+|import\(\s*)['"](\.[^'"]+\.mjs)['"]/g
        )) {
          const target = relative(kit, resolve(dirname(path), spec))
          assert(files.has(target), file + ' needs ' + target)
          if (file.startsWith('apps/' + key + '-native/'))
            assert(!target.startsWith('apps-internals/'), target)
        }
      }
      for (const name of ['LICENSE', 'hinge_helper.m', 'duo.mjs'])
        assert(files.has('vx/tools/native-kit/testing/duo/' + name), name)
    }
  )

test('build workflows and project launchers cannot select the retired engine', () => {
  const workflows = join(root, '.github/workflows')
  for (const name of readdirSync(workflows).filter(name =>
    /\.ya?ml$/.test(name)
  )) {
    assert.doesNotMatch(
      text(join(workflows, name)),
      /exact2[.-]|--no-exact3\b|539a36b928b688ac3ec1ad776ac3521ba900d3c0/i,
      name
    )
  }
  const catalog = macCatalog()
  for (const dir of [
    dirname(import.meta.dirname),
    ...[...builtins, ...catalog.keys].map(key => catalog.path(key))
  ]) {
    assert.doesNotMatch(
      text(join(dir, 'package.json')),
      /exact2[.-]|--no-exact3\b/i,
      dir
    )
    assert(!readdirSync(dir).includes('exact2.mjs'), dir)
  }
})
