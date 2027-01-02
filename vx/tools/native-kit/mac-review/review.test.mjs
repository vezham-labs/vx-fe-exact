import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { revision } from '../exact3-runtime.mjs'
import { registry } from '../registry.mjs'
import { digest, inputs, pair, workspace } from './inputs.mjs'
import { launchArgs } from './open.mjs'
import { serve } from './site.mjs'
import { address, bootCommand, checkNetwork } from './transfer.mjs'
import { receive } from './verify.mjs'

test(
  'built-in review layout accounts for display offsets, safe area, odd widths and overlap',
  { skip: process.platform !== 'darwin' },
  () => {
    const script = join(import.meta.dirname, 'tile.swift')
    const result = execFileSync(
      '/usr/bin/swift',
      ['-D', 'REVIEW_LAYOUT_TESTS', script],
      { encoding: 'utf8' }
    )
    assert.match(result, /Verified Mac review layouts/)
    const invalid = spawnSync(
      '/usr/bin/swift',
      [script, '/missing.app', 'http://127.0.0.1:7777/other', '--inspect'],
      { encoding: 'utf8' }
    )
    assert.equal(invalid.status, 1)
    assert.match(invalid.stderr, /loopback review root/)
  }
)

const temp = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-review-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
for (const name of [
  'playground',
  ...registry(workspace).map(row => row.name)
]) {
  test(
    name + ' stages the registered macOS identity and test suite',
    async () => {
      const { row, react } = pair(name)
      if (['todos', 'notes', 'crm', 'playground'].includes(name)) assert(react)
      if (react)
        assert.equal(
          react.name,
          name === 'playground' ? 'react-playground' : name
        )
      const job = await inputs(row)
      assert.equal(job.info.id, row.applicationId)
      assert.equal(job.info.sdk, revision)
      assert.equal(job.info.product, name)
      assert(job.info.tests.length && job.files[job.suite])
      assert.equal(job.info.inputs, (await inputs(row)).info.inputs)
      assert(
        !Object.keys(job.files).some(key =>
          /node_modules|\.env|\.test\.ts$|\.pem$|\.p12$/.test(key)
        )
      )
      const app = JSON.parse(job.files['app.json'])
      assert.equal(app.app.id, row.applicationId)
      assert(app.host.macos)
      assert(!job.files['app.ts'].includes("from '@vx/"))
      if (name === 'crm')
        assert.match(job.files['app.contract'], /state snapshot = "" persist/)
      if (name === 'todos')
        assert(job.files['modules/todo-store/macos/TodoStore.swift'])
      if (name === 'notes')
        assert(job.files['modules/notebook/macos/Notebook.swift'])
    }
  )
}

test('only Connected Todos opens with an isolated reference database and no sync port', async t => {
  const dir = temp(t)
  const app = join(dir, 'Review.app')
  const { row } = pair('todos')
  const { readDatabase } = await import(
    join(workspace, row.path, 'exact3/connected/migrate.mjs')
  )
  const first = await launchArgs(app, row)
  const second = await launchArgs(app, row)
  const file = args =>
    args
      .find(v => v.startsWith('VX_TODO_DATABASE='))
      .slice('VX_TODO_DATABASE='.length)
  assert.notEqual(file(first), file(second))
  assert(file(first).startsWith(dir + '/fixture-'))
  const store = readDatabase(file(first))
  assert.equal(store.version, 2)
  assert.deepEqual(store.entries, [])
  assert(
    first.includes('VX_TODO_REFERENCE=1') && first.includes('VX_TODO_PORT=')
  )
  assert.deepEqual(await launchArgs(app, pair('notes').row), ['-n', app])
  await assert.rejects(launchArgs(app, { ...row, applicationId: 'app.other' }))
})

test('only registered keys and private interfaces can start a review', () => {
  for (const arg of [
    undefined,
    '../../accounts',
    'unknown-private-project',
    'crm-native',
    '--help',
    'crm;echo bad'
  ])
    assert.throws(() => pair(arg))
  const lan = {
    en0: [{ address: '192.168.2.1' }],
    en1: [{ address: '10.1.2.3' }],
    en2: [{ address: '1.1.1.1' }]
  }
  assert.equal(address(undefined, lan), '192.168.2.1')
  assert.equal(address('10.1.2.3', lan), '10.1.2.3')
  for (const ip of ['1.1.1.1', '0.0.0.0', '10.1.1.1'])
    assert.throws(() => address(ip, lan))
  assert.throws(() => bootCommand('', '', '', 'mini"; rm'))
  const cmd = bootCommand(
    'https://192.168.2.1:2000/abc',
    'sha256//abcdef',
    'abcd',
    'lab-vezham'
  )
  assert(cmd.indexOf('LocalHostName') < cmd.indexOf('curl'))
  assert(cmd.includes('--pinnedpubkey'))
  assert(cmd.indexOf('shasum') < cmd.indexOf('node job.mjs'))
  execFileSync('bash', ['-n', '-c', cmd])
})

test('a network change retires the old listener without silently switching peers', () => {
  const ip = '192.168.2.2'
  checkNetwork(ip, { en0: [{ address: ip }], en1: [{ address: '10.1.2.3' }] })
  assert.throws(
    () => checkNetwork(ip, { en0: [{ address: '10.1.2.3' }] }),
    /changed networks/
  )
  assert.throws(() => checkNetwork(ip, {}), /changed networks/)
})

test('a mismatched receipt or damaged return stops before unpacking', t => {
  const dir = temp(t)
  const info = { product: 'crm', id: 'app.vezham.crm' }
  const report = { info, archive: digest('expected') }
  assert.throws(
    () => receive(dir, report, { ...info, id: 'app.vezham.notes' }),
    assert.AssertionError
  )
  writeFileSync(join(dir, 'review.zip'), 'changed')
  assert.throws(() => receive(dir, report, info), assert.AssertionError)
})

test('ZIP extraction rejects traversal, links, case collisions and extra apps', t => {
  const root = temp(t)
  const script = join(import.meta.dirname, 'unpack.py')
  const fixture = String.raw`import sys,zipfile,stat
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('Test.app/info', 'done')
    entry = zipfile.ZipInfo(sys.argv[2])
    if sys.argv[2].endswith('link'):
        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
    z.writestr(entry, 'test')`
  const zip = join(root, 'review.zip')
  for (const path of [
    '../evil',
    'Test.app/../bad',
    'Test.app/link',
    'Other.app/Info',
    'Test.app/INFO',
    'Test.app/safe'
  ]) {
    execFileSync('python3', ['-I', '-B', '-c', fixture, zip, path])
    const dest = temp(t)
    const result = spawnSync('python3', ['-I', '-B', script], {
      cwd: dest,
      input: readFileSync(zip)
    })
    if (path.endsWith('safe')) {
      assert.equal(result.status, 0)
      assert.equal(readFileSync(join(dest, path), 'utf8'), 'test')
    } else {
      assert.notEqual(result.status, 0)
      assert.match(String(result.stderr), /ValueError/)
      assert.deepEqual(readdirSync(dest), [])
    }
  }
})

test('React review serves a fixed snapshot only on loopback', async t => {
  const dir = temp(t)
  writeFileSync(join(dir, '_shell.html'), 'react')
  mkdirSync(join(dir, 'assets/.private'), { recursive: true })
  writeFileSync(join(dir, 'assets/.private/info.json'), 'hidden')
  writeFileSync(join(dir, 'assets/module.mjs'), 'export default true')
  writeFileSync(join(dir, '.env'), 'hidden')
  writeFileSync(join(dir, 'main.js.map'), 'hidden')
  const { server, url } = await serve(dir)
  t.after(() => server.close())
  assert.equal(server.address().address, '127.0.0.1')
  writeFileSync(join(dir, '_shell.html'), 'changed')
  assert.equal(await (await fetch(url)).text(), 'react')
  const module = await fetch(url + 'assets/module.mjs')
  assert.equal(module.headers.get('content-type'), 'text/javascript')
  for (const file of [
    '.env',
    'assets/.private/info.json',
    'main.js.map',
    'review',
    'native',
    'absent'
  ])
    assert.equal((await fetch(url + file)).status, 404)
  assert.equal((await fetch(url, { method: 'POST' })).status, 404)
})

test('a review requires a regular shell and cannot shadow the paired preview', async t => {
  const dir = temp(t)
  const other = join(dir, 'other.html')
  writeFileSync(other, 'fixture')
  symlinkSync(other, join(dir, '_shell.html'))
  await assert.rejects(serve(dir), /regular React shell/)
  await assert.rejects(
    serve(dir, [['/other.html', other]]),
    /Duplicate review path/
  )
})
