import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'

import { writeDatabase } from '../../../../apps/todos-native/exact3/connected/migrate.mjs'
import { generate, runtime, simulator } from './swift-build.mjs'

export const buildAccount = dir => {
  const [module] = generate(dir, { todos: 'TodoStore' })
  const [bindings, store] = module.files
  const source = dirname(store)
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
    join(import.meta.dirname, 'FixtureHost.swift'),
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
