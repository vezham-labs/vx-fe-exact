import { spawn } from 'node:child_process'
import { join } from 'node:path'

import { writeDatabase } from '../../../../apps/todos-native/exact3/connected/migrate.mjs'
import { runSuite } from './session.mjs'
import { generate, runtime, simulator } from './swift-build.mjs'

const here = import.meta.dirname

await runSuite('ios', dir => {
  const modules = generate(dir)
  simulator(dir, modules)
  const swift = runtime(dir, 'macosx', 'arm64-apple-macos14')
  const executable = join(dir, 'provider-test')
  swift(
    ...modules.flatMap(m => m.files),
    join(here, 'ProviderTest.swift'),
    '-o',
    executable
  )
  const database = join(dir, 'todos.sqlite')
  writeDatabase(database, [])
  return port =>
    spawn(executable, [], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 120000,
      env: {
        HOME: dir,
        TMPDIR: dir,
        PATH: process.env.PATH,
        VX_TODO_DATABASE: database,
        VX_TODO_PORT: port,
        VX_NOTES_DATABASE: join(dir, 'notes.sqlite')
      }
    })
})
console.log(
  'PASS macOS exercised the generated Swift calls, staged TypeScript and loopback Go API'
)
