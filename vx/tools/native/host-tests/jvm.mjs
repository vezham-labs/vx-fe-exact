import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, delimiter, join } from 'node:path'

import { androidLibraries, testJars } from '../exact3-android-libs.mjs'
import { runSuite } from './session.mjs'

const here = import.meta.dirname
const compiler = 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler'
const provider = 'app.vezham.pilot.ProviderTestKt'
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin/java')
  : 'java'

const compile = (dir, paths) => {
  const kotlin = join(dir, 'providers.jar')
  const cp = paths.join(delimiter)
  const source = (product, pkg, name) =>
    join(dir, product, 'modules', pkg, 'android', name + '.kt')
  const common = source('todos', 'todo-store', 'PilotStore')
  assert.deepEqual(
    readFileSync(common),
    readFileSync(source('notes', 'notebook', 'PilotStore'))
  )
  const check = (out, classpath) =>
    execFileSync(
      java,
      [
        '-Xmx384m',
        '-cp',
        cp,
        compiler,
        '-Werror',
        '-no-stdlib',
        '-no-reflect',
        '-classpath',
        classpath,
        '-jvm-target',
        '17',
        '-d',
        out,
        common,
        source('todos', 'todo-store', 'TodoStore'),
        source('notes', 'notebook', 'Notebook'),
        join(here, 'ExactModuleContext.kt'),
        join(here, 'ProviderTest.kt')
      ],
      { cwd: dir, stdio: 'inherit', timeout: 120000 }
    )
  // vx-bot/NOTE: A desktop driver can expose APIs that the shipped Android library lacks.
  const android = androidLibraries
    .filter(name => name.endsWith('.aar'))
    .map(name => {
      const aar = join(dir, 'todos/modules/todo-store/android', name)
      const file = join(dir, name + '.jar')
      writeFileSync(file, execFileSync('unzip', ['-p', aar, 'classes.jar']))
      return file
    })
  check(
    join(dir, 'android-api.jar'),
    [
      ...android,
      ...paths.filter(path => !basename(path).startsWith('sqlite-'))
    ].join(delimiter)
  )
  check(kotlin, cp)
  console.log(
    'PASS Kotlin entry points compiled against Android and JVM SQLite classes'
  )
  return [kotlin, ...paths].join(delimiter)
}

await runSuite('android', dir => {
  const cp = compile(dir, testJars())
  return port =>
    spawn(
      java,
      ['-Xmx160m', '-Djava.io.tmpdir=' + dir, '-cp', cp, provider, dir, port],
      { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'], timeout: 120000 }
    )
})
console.log(
  'PASS Kotlin denied mismatched identity, expired lease and late response after sign-out'
)
