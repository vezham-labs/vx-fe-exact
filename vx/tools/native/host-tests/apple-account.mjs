import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { writeDatabase } from '../../../../apps/todos-native/exact3/connected/migrate.mjs'
import { generate, runtime, simulator } from './swift-build.mjs'

const source = resolve(
  import.meta.dirname,
  '../../../../apps/todos-native/exact3/connected/native-account'
)

// vx-bot/NOTE: Keep the same schema, SQLite operations and generated call adapter. The lab transport stays in the normal builds.
export const buildAccount = dir => {
  const [module] = generate(dir, { todos: 'TodoStore' })
  const [bindings, store] = module.files
  const parts = readFileSync(store, 'utf8').split(
    '  private final class LocalOnly:'
  )
  assert.equal(parts.length, 2)
  assert.match(parts[0], /func stamp\(/)
  assert.doesNotMatch(parts[0], /VX_TODO_REFERENCE|VX_TODO_PORT|__vx/)
  writeFileSync(
    store,
    [
      parts[0],
      '  let account = TodoAccount()',
      '  override func destroy() { account.destroy() }',
      '}'
    ].join('\n')
  )
  const files = [
    bindings,
    store,
    join(source, 'Account.swift'),
    join(source, 'AppleLogin.swift')
  ]
  const host = [...files, join(source, 'Host.swift')]
  simulator(dir, [{ name: module.name, files: host }])
  const swift = runtime(dir, 'macosx', 'arm64-apple-macos14')
  swift(
    '-emit-library',
    '-module-name',
    module.name,
    ...host,
    '-o',
    join(dir, 'libAccount.dylib')
  )
  console.log('PASS arm64 macOS 14 Apple sign-in and Todos store link')
  const executable = join(dir, 'account-probe')
  swift(
    '-D',
    'VX_TODOS_LOGIN_FIXTURE',
    ...files,
    join(import.meta.dirname, 'Probe.swift'),
    '-o',
    executable
  )
  const database = join(dir, 'todos.sqlite')
  writeDatabase(database, [])
  return ({ issuer, origin }) =>
    spawn(executable, [], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 60000,
      env: {
        HOME: dir,
        TMPDIR: dir,
        PATH: process.env.PATH,
        VX_TODO_DATABASE: database,
        TEST_ISSUER: issuer,
        TEST_ORIGIN: origin
      }
    })
}
