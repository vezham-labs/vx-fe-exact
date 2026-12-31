import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { basename, delimiter, join } from 'node:path'

import {
  androidLibraries,
  testJars
} from '../../native-kit/exact3-android-libs.mjs'

const here = import.meta.dirname
const compiler = 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler'
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin/java')
  : 'java'

export const buildJvm = (dir, provider, files) => {
  const paths = testJars()
  const kotlin = join(dir, 'providers.jar')
  const cp = paths.join(delimiter)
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
        join(here, 'ExactModuleContext.kt'),
        ...files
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
  const cpAll = [kotlin, ...paths].join(delimiter)
  return (...args) =>
    spawn(
      java,
      [
        '-Xmx160m',
        '-Djava.io.tmpdir=' + dir,
        '-cp',
        cpAll,
        provider,
        dir,
        ...args
      ],
      { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'], timeout: 120000 }
    )
}
