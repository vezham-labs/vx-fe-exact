import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { withFallowRoot } from './fallow-worktree.mjs'

const fixture = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-fallow-fixture-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (cwd, ...args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: root }
    })
  const app = 'apps-internals/ops/mobile/journal-native'
  const save = (name, value) => writeFileSync(join(root, name), value)
  git(root, 'init', '-q')
  mkdirSync(join(root, app), { recursive: true })
  save('.gitignore', '.exact/\nnode_modules/\n')
  save('package.json', '{}')
  save('pnpm-workspace.yaml', "packages:\n  - 'apps*/**/*-native'\n")
  save(app + '/package.json', '{"private":true}')
  save(app + '/exact.mjs', '')
  save(app + '/app.ts', 'before')
  save('removed.ts', 'before')
  git(root, 'add', '.')
  git(
    root,
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'user.name=Fixture',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'fixture'
  )
  return { root, app, git, save }
}

test('normal checkouts audit the existing directory', t => {
  const { root } = fixture(t)
  assert.equal(
    withFallowRoot(root, cwd => cwd),
    root
  )
})

test('the audit sees working sources, Git history and installed packages without following Exact', t => {
  const { root, app, git, save } = fixture(t)
  save(app + '/app.ts', 'current')
  save(app + '/new.ts', 'untracked')
  rmSync(join(root, 'removed.ts'))
  for (const base of [root, join(root, app)])
    mkdirSync(join(base, 'node_modules'))
  const scratch = join(root, app, '.exact')
  mkdirSync(scratch)
  const checkout = join(scratch, 'checkout')
  symlinkSync(root, checkout, 'junction')
  const status = git(root, 'status', '--porcelain')
  let working
  const result = withFallowRoot(root, cwd => {
    working = cwd
    assert.notEqual(working, root)
    assert.equal(git(cwd, 'rev-parse', 'HEAD'), git(root, 'rev-parse', 'HEAD'))
    assert.equal(git(cwd, 'status', '--porcelain'), status)
    assert.equal(readFileSync(join(cwd, app, 'app.ts'), 'utf8'), 'current')
    assert.equal(readFileSync(join(cwd, app, 'new.ts'), 'utf8'), 'untracked')
    assert.equal(existsSync(join(cwd, 'removed.ts')), false)
    assert.equal(existsSync(join(cwd, app, '.exact')), false)
    for (const base of ['', app])
      assert.equal(
        realpathSync(join(cwd, base, 'node_modules')),
        realpathSync(join(root, base, 'node_modules'))
      )
    return 91
  })
  assert.equal(result, 91)
  assert(!existsSync(working))
  assert.throws(
    () =>
      withFallowRoot(root, cwd => {
        working = cwd
        throw Error('audit interrupted')
      }),
    /audit interrupted/
  )
  assert(!existsSync(working))
  assert.equal(realpathSync(checkout), realpathSync(root))
  assert.equal(git(root, 'status', '--porcelain'), status)
})
