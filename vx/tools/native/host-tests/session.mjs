import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

import { startLab } from '../../../../apps/todos-native/exact3/connected/lab.mjs'
import { apps } from '../../native-kit/exact3-payload.mjs'
import { stageConnected, stageNotes } from '../../native-kit/exact3-stage.mjs'
import { env } from '../../native-kit/exact3.mjs'
import { exercise } from './exercise.mjs'

export const stage = (
  dir,
  product,
  target,
  prepare = product === 'todos' ? stageConnected : stageNotes
) => {
  const folder = join(dir, product)
  prepare(folder, target)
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

export const connect = child => {
  const exit = once(child, 'close')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const call = async (op, args = {}) => {
    child.stdin.write(JSON.stringify({ op, args }) + '\n')
    const row = await lines.next()
    assert(!row.done, 'Storage provider stopped')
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

export const runSuite = async (target, build) => {
  assert(
    process.env.TODO_API_BIN,
    'Set TODO_API_BIN to the loopback Go fixture'
  )
  const dir = realpathSync(
    mkdtempSync(join(tmpdir(), 'vx-exact3-' + target + '-'))
  )
  try {
    const todos = await stage(dir, 'todos', target)
    const notes = await stage(dir, 'notes', target)
    const start = build(dir)
    const site = join(dir, 'empty')
    mkdirSync(site)
    const lab = await startLab(dir, site, site, true)
    try {
      const session = async action => {
        const client = connect(start(lab.port))
        todos.bind(client.call)
        notes.bind(client.call)
        try {
          return await action(client.call)
        } finally {
          await client.stop()
        }
      }
      await exercise({ dir, session, todos, notes, accounts: lab.accounts })
    } finally {
      await lab.stop()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
