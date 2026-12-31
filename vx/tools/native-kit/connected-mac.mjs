import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

// vx-bot/NOTE: Drive an archived client against a disposable SQLite copy for recovery tests.
export const macSession = async ({ app, folder, name, first, seed = 1 }) => {
  const child = spawn(join(app, 'Contents/MacOS', 'Connected Todos'), [], {
    cwd: folder,
    env: {
      PATH: process.env.PATH,
      HOME: folder,
      TMPDIR: folder,
      EXACT_AGENT: '1',
      EXACT_AGENT_SEED: String(seed),
      EXACT_AGENT_STORAGE: name,
      ...(first ? { EXACT_AGENT_STORAGE_FRESH: '1' } : {}),
      EXACT_FEEDBACK: '0'
    },
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 100000
  })
  const exit = once(child, 'exit')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const ask = async req => {
    if (req) child.stdin.write(JSON.stringify(req) + '\n')
    const { done, value } = await lines.next()
    assert(!done, 'Mac closed unexpectedly')
    const result = JSON.parse(value)
    assert(!result.error, result.error)
    return result
  }
  const read = async () => {
    const clock = await ask({ op: 'clock', data: true })
    assert.equal(clock.settled, true)
    return (await ask({ op: 'state' })).resources.data
  }
  const act = async (testId, event = { op: 'tap' }) => {
    const { nodes } = await ask({ op: 'tree' })
    const node = nodes.find(n => !n.inactive && n.props.testId === testId)
    assert(node, 'Missing control ' + testId)
    await ask({ ...event, id: node.id })
    return read()
  }
  const close = async () => {
    if (!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.end()
    await exit
  }
  try {
    const hello = await ask()
    assert(hello.ready && hello.views > 0)
    console.log('Started standalone macOS client', child.pid)
    return {
      ask,
      read,
      act,
      close,
      advance: async ms => {
        assert(Number.isSafeInteger(ms) && ms > 0)
        const { clock } = await ask({ op: 'clock', data: true })
        assert(Number.isFinite(clock))
        await ask({ op: 'clock', to: clock + ms })
        return read()
      },
      tree: async () =>
        (await ask({ op: 'tree' })).nodes.filter(node => !node.inactive)
    }
  } catch (error) {
    await close()
    throw error
  }
}
