import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { macSession } from './mac-drive.mjs'

export const buildMac = ({ api, folder }) => {
  const source = resolve(import.meta.dirname, '../../todos-native')
  const exact = realpathSync(
    process.env.EXACT || join(source, '.exact/checkout')
  )
  const config = join(source, 'connected')
  const dir = join(folder, 'connected-todos')
  assert.match(api, /^http:\/\/127\.0\.0\.1:[0-9]+$/)
  mkdirSync(dir)
  for (const name of ['app.contract', 'app.json'])
    copyFileSync(join(config, name), join(dir, name))
  // vx-bot/NOTE: Keep the lab crate owner separate from the real Todos client when the cache is shared.
  const launcher = readFileSync(join(source, 'exact.mjs'), 'utf8')
  const from = 'name: "todos-native"'
  assert.equal(launcher.split(from).length, 2)
  writeFileSync(
    join(dir, 'exact.mjs'),
    launcher.replace(from, 'name: "todos-connected"'),
    { mode: 0o700 }
  )
  copyFileSync(
    resolve(source, '../../packages/vx/products/todos/src/connected.ts'),
    join(dir, 'connected.ts')
  )
  const template = readFileSync(join(config, 'app.ts.template'), 'utf8')
  assert.equal(template.split('LAB_ORIGIN').length, 2)
  writeFileSync(join(dir, 'app.ts'), template.replace('LAB_ORIGIN', api))
  const env = {
    ...process.env,
    EXACT: exact,
    CARGO_TARGET_DIR: join(source, 'target'),
    CARGO_BUILD_JOBS: '2',
    EXACT_SWIFT_JOBS: '1',
    EXACT_FEEDBACK: '0'
  }
  const exec = (file, args) =>
    execFileSync(file, args, {
      encoding: 'utf8',
      cwd: dir,
      env,
      timeout: 1200000,
      maxBuffer: 10 * 1024 * 1024
    })
  exec('./exact.mjs', [
    'contract',
    'types',
    'app.contract',
    '-o',
    'app.contract.d.ts'
  ])
  exec(resolve(source, '../../node_modules/.bin/tsc'), [
    '--ignoreConfig',
    '--strict',
    '--skipLibCheck',
    '--lib',
    'es2022,dom',
    '--target',
    'es2022',
    '--module',
    'esnext',
    '--moduleResolution',
    'bundler',
    '--noEmit',
    'app.ts'
  ])
  const output = exec('./exact.mjs', ['mac'])
  const found = output.match(/^local client: (.+Connected Todos\.app)$/m)
  assert(found, 'Missing connected macOS client')
  const app = realpathSync(found[1])
  assert(
    app.startsWith(realpathSync(env.CARGO_TARGET_DIR) + '/') &&
      app.endsWith('/app.vezham.todos.lab/macos/Connected Todos.app')
  )
  exec('codesign', ['--verify', '--strict', '--deep', app])
  return app
}

export const crossClient = async ({
  app,
  folder,
  one,
  synced,
  refresh,
  button,
  checked,
  feed,
  expect
}) => {
  const name = 'cross-' + randomUUID()
  const start = first => macSession({ app, folder, name, first })
  await one
    .getByRole('textbox', { name: 'New todo' })
    .fill('Shared from the browser')
  await button(one, 'Add').click()
  await expect.poll(async () => (await feed()).cursor).toBe(7)
  await synced(one)
  let native
  try {
    native = await start(true)
    assert.equal((await native.read()).items.length, 0)
    const received = await native.act('sync')
    assert.equal(received.cursor, 7, received.message)
    const task = received.items.find(
      item => item.title === 'Shared from the browser'
    )
    assert(task && !task.done)
    const queued = await native.act('toggle-' + task.id)
    assert.equal(queued.pending, 1)
    assert(queued.items.find(item => item.id === task.id).done)
    await native.close()
    native = await start(false)
    const before = await native.read()
    assert.equal(before.pending, 1, before.message)
    assert.equal((await feed()).cursor, 7)
    assert.equal((await native.act('sync')).pending, 0)
    assert.equal((await feed()).cursor, 8)
    await refresh(one)
    await expect(checked(one, task.title)).toBeChecked()
    await button(one, 'Delete ' + task.title).click()
    await expect.poll(async () => (await feed()).cursor).toBe(9)
    await native.close()
    native = await start(false)
    const after = await native.act('sync')
    assert.equal(after.cursor, 9, after.message)
    assert.equal(
      after.items.some(item => item.id === task.id),
      false
    )
    console.log(
      'PASS web creation, dedicated Exact macOS completion, SQLite restart and deletion convergence'
    )
  } finally {
    await native?.close()
  }
}
