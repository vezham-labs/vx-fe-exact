import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

import { startLab } from '../../../../apps/todos-native/exact3/connected/lab.mjs'
import { apps } from '../../release/exact3-payload.mjs'
import { androidLibraries, testJars } from '../exact3-android-libs.mjs'
import { stageConnected, stageNotes } from '../exact3-stage.mjs'
import { env } from '../exact3.mjs'
import { exercise } from './exercise.mjs'

const here = import.meta.dirname
const compiler = 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler'
const provider = 'app.vezham.pilot.ProviderTestKt'
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin/java')
  : 'java'

const stage = (dir, product) => {
  const folder = join(dir, product)
  const prepare = product === 'todos' ? stageConnected : stageNotes
  prepare(folder, 'android')
  const { provider, operations } = apps[product]
  // vx-bot/NOTE: Keep the product adapters and rules intact. Replace only Exact's native call transport.
  const entries = operations.map(
    name => 'export const ' + name + ' = args => call("' + name + '",args)'
  )
  const shim = join(folder, 'calls.mjs')
  writeFileSync(
    shim,
    ['let call', 'export const bind = fn => {call=fn}', ...entries].join('\n')
  )
  const entry = join(folder, 'entry.ts')
  writeFileSync(
    entry,
    'export * from "./app"\nexport {bind} from "./calls.mjs"\n'
  )
  const out = join(folder, 'test.mjs')
  execFileSync(
    join(env.EXACT_TS_TOOLS_DIR, 'bin/esbuild'),
    [
      entry,
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--alias:' + provider + '=' + shim,
      '--outfile=' + out
    ],
    { cwd: folder }
  )
  return import(pathToFileURL(out))
}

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

const connect = (dir, cp, port) => {
  const child = spawn(
    java,
    ['-Xmx160m', '-Djava.io.tmpdir=' + dir, '-cp', cp, provider, dir, port],
    { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'], timeout: 120000 }
  )
  const exit = once(child, 'close')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const call = async (op, args = {}) => {
    child.stdin.write(JSON.stringify({ op, args }) + '\n')
    const row = await lines.next()
    assert(!row.done, 'JVM provider stopped')
    const reply = JSON.parse(row.value)
    if (reply.error) throw new Error('Provider ' + op + ': ' + reply.error)
    assert(Object.hasOwn(reply, 'value'))
    return reply.value
  }
  return {
    call,
    stop: async () => {
      child.stdin.end()
      const [status] = await exit
      assert.equal(status, 0)
    }
  }
}

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vx-exact3-jvm-')))
try {
  const jars = testJars()
  const todos = await stage(dir, 'todos')
  const notes = await stage(dir, 'notes')
  const classpath = compile(dir, jars)
  const site = join(dir, 'empty')
  mkdirSync(site)
  const lab = await startLab(dir, site, site, true)
  try {
    const session = async action => {
      const client = connect(dir, classpath, lab.port)
      todos.bind(client.call)
      notes.bind(client.call)
      try {
        return await action(client.call)
      } finally {
        await client.stop()
      }
    }
    await exercise({ dir, session, todos, notes, accounts: lab.accounts })
    console.log(
      'PASS denied mismatched identity, expired lease and late response after sign-out'
    )
  } finally {
    await lab.stop()
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
