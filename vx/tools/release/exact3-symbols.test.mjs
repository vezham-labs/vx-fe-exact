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

import { releaseApps } from '../native-kit/exact3-payload.mjs'
import {
  cloudDeviceRoot,
  createBuildRoot,
  deviceEnvironment,
  deviceSections,
  stageInputs,
  verifyCompactStubs,
  withBuildMask
} from '../native-kit/exact3-work.mjs'
import { verifySymbols } from './exact3-symbols.mjs'

test('reject unknown products, renamed executables, cross-product and malformed symbol archives before extraction', () => {
  const inspect = (product, name, archive) =>
    verifySymbols(product, name, archive, '/unused')
  const crm = 'VezhamCRM-0123456789ab.dSYM.zip'
  assert.throws(
    () => inspect('lab', 'VezhamCRM', crm),
    /Unknown release product/
  )
  assert.throws(
    () => inspect('crm', 'VezhamNotes', crm),
    /Unexpected product executable/
  )
  assert.throws(
    () => inspect('notes', 'VezhamNotes', crm),
    /Unexpected product symbols/
  )
  assert.throws(
    () => inspect('crm', 'VezhamCRM', crm.slice(0, -9)),
    /regular expression/
  )
  assert.throws(
    () => inspect('crm', 'VezhamCRM', crm.replace('ab.', 'ff12.')),
    /regular expression/
  )
})

for (const [product, { executable }] of Object.entries(releaseApps))
  test(
    product +
      ' matches real arm64 symbols to the final executable and rejects a different build',
    {
      skip: process.platform !== 'darwin' || process.arch !== 'arm64'
    },
    t => {
      const dir = mkdtempSync(join(tmpdir(), 'exact3-symbols-'))
      t.after(() => rmSync(dir, { recursive: true, force: true }))
      const app = join(dir, executable)
      const src = join(dir, 'example.c')
      const stem = executable + '-0123456789ab'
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
      assert.match(verifySymbols(product, app, archive, dir), /^[0-9A-F-]{36}$/)
      build(2)
      assert.throws(
        () => verifySymbols(product, app, archive, dir),
        /another executable/
      )
      const member = join(dsym, 'Contents/Resources/DWARF', executable)
      rmSync(archive)
      rmSync(member)
      copyFileSync(app, member)
      execFileSync('/usr/bin/ditto', ['-c', '-k', folder, archive])
      assert.throws(
        () => verifySymbols(product, app, archive, dir),
        /Missing debug info/
      )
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
  assert.equal(
    child.ADDITIONAL_SWIFT_DRIVER_FLAGS,
    '-num-threads 1 -Xlinker -reproducible -Xlinker -objc_stubs_small'
  )
  assert.equal(parent.ADDITIONAL_SWIFT_DRIVER_FLAGS, undefined)
  for (const dir of [join(base, 'ios-notes'), cloudDeviceRoot(base, 'crm')]) {
    const sibling = deviceEnvironment(parent, dir, '1700000000')
    assert.equal(
      sibling.ADDITIONAL_SWIFT_DRIVER_FLAGS,
      child.ADDITIONAL_SWIFT_DRIVER_FLAGS
    )
    assert.equal(sibling.TMPDIR, join(dir, 'tmp'))
  }
  assert.equal(child.TMPDIR, join(root, 'tmp'))
  assert.equal(parent.TMPDIR, '/old')
  assert.throws(() => deviceEnvironment(parent, root, '1700000000'), /EEXIST/)
})

test('section diagnostics ignore empty sections and reject truncated executables', () => {
  const section = (name, offset) => `Section
 sectname ${name}
 segname __TEXT
 addr 0x010001
 size 0x03
 offset ${offset}
`
  const input = Buffer.from('0abc')
  const layout = section('__text', 1) + section('__bss', 0)
  assert.deepEqual(deviceSections(input, layout), [
    {
      segment: '__TEXT',
      name: '__text',
      offset: 1,
      size: 3,
      digest: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    }
  ])
  assert.throws(() => deviceSections(input.subarray(0, 3), layout))
  assert.throws(() => deviceSections(input, ''))
})

test(
  'all three device builds link compact stubs and keep the executable and debug UUID in sync',
  {
    skip: process.platform !== 'darwin' || process.arch !== 'arm64'
  },
  t => {
    const base = mkdtempSync(join(realpathSync(tmpdir()), 'vx-device-'))
    t.after(() => rmSync(base, { recursive: true, force: true }))
    const file = join(base, 'main.swift')
    writeFileSync(
      file,
      'import Foundation\nprint(ProcessInfo.processInfo.processName)\n'
    )
    const sdk = execFileSync(
      'xcrun',
      ['--sdk', 'iphoneos', '--show-sdk-path'],
      { encoding: 'utf8' }
    ).trim()
    const compile = (worker, name, i) => {
      const dir = cloudDeviceRoot(worker, name)
      const env = deviceEnvironment(
        { ...process.env, SDKROOT: sdk, ZERO_AR_DATE: '1' },
        dir,
        '1700000000'
      )
      const path = join(dir, 'Fixture')
      const args = [
        'swiftc',
        '-Osize',
        '-whole-module-optimization',
        '-gline-tables-only',
        '-module-name',
        'Fixture',
        '-target',
        'arm64-apple-ios17.0',
        '-sdk',
        sdk,
        file,
        '-o',
        path
      ]
      const run = (...args) =>
        execFileSync('xcrun', args, { encoding: 'utf8', env })
      const jobs = run(...args, '-driver-print-jobs')
      assert.match(jobs, /-reproducible/)
      assert.match(jobs, /-objc_stubs_small/)
      utimesSync(file, 1700000000 + i, 1700000000 + i)
      run(...args)
      const uuid = run('dwarfdump', '--uuid', path).split(' ')[1]
      assert.match(uuid, /^[A-F0-9-]{36}$/i)
      assert.equal(
        run('dwarfdump', '--uuid', path + '.dSYM').split(' ')[1],
        uuid
      )
      // vx-bot/NOTE: Match Exact's finalize_bundle step after saving debug symbols.
      run('strip', '-S', '-x', path)
      assert.equal(run('dwarfdump', '--uuid', path).split(' ')[1], uuid)
      const binary = readFileSync(path)
      const layout = deviceSections(binary, run('otool', '-l', path))
      verifyCompactStubs(binary, layout)
      assert.throws(() =>
        verifyCompactStubs(Buffer.alloc(binary.length), layout)
      )
      return binary
    }
    // vx-bot/NOTE: Compare identical product paths on two workers. A different
    // product directory length can change the executable's debug UUID.
    const workers = ['first', 'other'].map(slot => {
      const directory = join(base, slot)
      mkdirSync(directory, { mode: 0o700 })
      return directory
    })
    for (const name of ['todos', 'notes', 'crm']) {
      const [first, second] = workers.map((worker, i) =>
        compile(worker, name, i)
      )
      assert(first.equals(second), name + ' device executables differ')
    }
  }
)
