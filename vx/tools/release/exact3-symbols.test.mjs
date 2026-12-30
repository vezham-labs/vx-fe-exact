import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { verifySymbols } from './exact3-symbols.mjs'
import {
  cloudDeviceRoot,
  createBuildRoot,
  deviceEnvironment,
  stageInputs,
  withBuildMask
} from './exact3-work.mjs'

test(
  'match real arm64 symbols to the final executable and reject a different build',
  {
    skip: process.platform !== 'darwin' || process.arch !== 'arm64'
  },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'exact3-symbols-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const app = join(dir, 'ConnectedTodos')
    const src = join(dir, 'example.c')
    const stem = 'ConnectedTodos-0123456789ab'
    const folder = join(dir, 'symbols')
    const archive = join(dir, stem + '.dSYM.zip')
    const build = code => {
      writeFileSync(src, 'int main(void) { return ' + code + '; }\n')
      const obj = join(dir, 'example.o')
      execFileSync('xcrun', [
        'clang',
        '-arch',
        'arm64',
        '-g',
        '-c',
        src,
        '-o',
        obj
      ])
      execFileSync('xcrun', ['clang', '-arch', 'arm64', obj, '-o', app])
    }
    build(1)
    mkdirSync(folder)
    const dsym = join(folder, stem + '.app.dSYM')
    execFileSync('xcrun', ['dsymutil', app, '-o', dsym])
    execFileSync('/usr/bin/ditto', ['-c', '-k', folder, archive])
    execFileSync('xcrun', ['strip', '-S', '-x', app])
    assert.match(verifySymbols(app, archive, dir), /^[0-9A-F-]{36}$/)
    build(2)
    assert.throws(() => verifySymbols(app, archive, dir), /another executable/)
    const member = join(dsym, 'Contents/Resources/DWARF/ConnectedTodos')
    rmSync(archive)
    rmSync(member)
    copyFileSync(app, member)
    execFileSync('/usr/bin/ditto', ['-c', '-k', folder, archive])
    assert.throws(() => verifySymbols(app, archive, dir), /Missing debug info/)
    assert(!readdirSync(dir).some(path => path.startsWith('symbols-')))
  }
)

test('private release roots, staged modes and linked bytes stay stable across paths and object times', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const parent = join(dir, 'é')
  mkdirSync(parent)
  const first = createBuildRoot('todos', dir)
  const second = createBuildRoot('todos', parent)
  assert.notEqual(first, second)
  const contents = 'int main(void) {return 0;}\n'
  const stages = [first, second].map((root, i) => {
    assert.equal(Buffer.byteLength(root), 96)
    assert.equal(statSync(root).mode & 0o777, 0o700)
    const file = join(root, 'main.c')
    writeFileSync(file, contents)
    chmodSync(file, i ? 0o644 : 0o600)
    return stageInputs(root)
  })
  assert.equal(stages[0][0].mode, 0o644)
  assert.deepEqual(stages[0], stages[1])
  const saved = process.umask()
  assert.throws(
    () =>
      withBuildMask(() => {
        throw new Error('interrupted')
      }),
    /interrupted/
  )
  assert.equal(process.umask(), saved)
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return
  const object = join(dir, 'same.o')
  execFileSync('xcrun', [
    'clang',
    '-c',
    '-g',
    join(first, 'main.c'),
    '-o',
    object
  ])
  const link = (root, time) => {
    const input = join(root, 'same.o')
    const output = join(root, 'binary')
    copyFileSync(object, input)
    utimesSync(input, time, time)
    withBuildMask(() =>
      execFileSync('xcrun', ['clang', '-g', input, '-o', output], {
        env: { ...process.env, ZERO_AR_DATE: '1', TMPDIR: root }
      })
    )
    execFileSync('xcrun', ['strip', '-S', '-x', output])
    return readFileSync(output)
  }
  // vx-bot/NOTE: Independent runners write identical objects at different times.
  assert.deepEqual(link(first, 1700000000), link(second, 1700003600))
  assert.equal(process.umask(), saved)
})

test('iOS Cloud inputs use exclusive product roots and a stable build clock in each private worker', t => {
  const base = mkdtempSync(join(realpathSync(tmpdir()), 'vx-reproducible-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  chmodSync(base, 0o755)
  assert.throws(() => cloudDeviceRoot(base, 'todos'), /Private worker/)
  chmodSync(base, 0o700)
  assert.throws(() => cloudDeviceRoot(base, '../escape'))
  const root = cloudDeviceRoot(base, 'todos')
  assert.equal(root, join(base, 'ios-todos'))
  assert.equal(statSync(root).mode & 0o777, 0o700)
  assert.throws(() => cloudDeviceRoot(base, 'todos'), /EEXIST/)
  assert.notEqual(cloudDeviceRoot(base, 'notes'), root)
  const parent = { ZERO_AR_DATE: '1', TMPDIR: '/old' }
  assert.throws(() => deviceEnvironment(parent, root, 'invalid'))
  assert.throws(() => deviceEnvironment({}, root, '1700000000'))
  const child = deviceEnvironment(parent, root, '1700000000')
  assert.equal(child.SOURCE_DATE_EPOCH, '1700000000')
  assert.equal(child.SWIFT_DETERMINISTIC_HASHING, '1')
  assert.equal(child.TMPDIR, join(root, 'tmp'))
  assert.equal(parent.TMPDIR, '/old')
  assert.throws(() => deviceEnvironment(parent, root, '1700000000'), /EEXIST/)
})
