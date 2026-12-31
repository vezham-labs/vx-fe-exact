import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

// vx-bot/NOTE: This Node test file has its own process, like a standalone mini run.
process.argv.splice(2, 0, '--interactions')
process.env.VX_LAB_REGISTERED = 'sample'
process.env.VX_LAB_TITLE = 'Example'
const { exact, updates, target, sha } =
  await import('../../../vx/tools/native-kit/testing/android-probe.mjs')
const { runInteractions } = await import('./exact3/registered-check.mjs')

const setup = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-int-'))
  const cwd = process.cwd()
  t.after(() => {
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  })
  process.chdir(root)
  const pack = project => ({
    project,
    target,
    version: 3,
    engine: exact,
    plan: Buffer.from('EXPL' + 'x'.repeat(60)).toString('base64'),
    ibc: Buffer.from('IBC0' + 'y'.repeat(60)).toString('base64')
  })
  const initial = {
    generation: 0,
    pid: 7,
    state: 'ready',
    digest: '',
    session: randomUUID(),
    project: 'notes',
    version: 3
  }
  const data = JSON.stringify({
    project: 'sample',
    packets: [pack('sample'), pack('notes')]
  })
  writeFileSync(target + '.json', data)
  const log = join(root, 'interactions.json')
  const options = {
    initial,
    root,
    platform: target,
    kit: 'a'.repeat(64),
    device: { family: 'android' },
    apply: ({ packet, digest }) => ({
      ...initial,
      project: packet.project,
      generation: packet.generation,
      digest
    }),
    exercise: status => {
      assert.equal(status.project, 'sample')
      return [{ phase: 'write' }]
    }
  }
  return { log, data, options }
}
test('opt-in tests run only in the registered project and record the return to Notes', async t => {
  const { options, log, data } = setup(t)
  assert.deepEqual(updates, ['registered', 'notes'])
  await runInteractions(options)
  const report = JSON.parse(readFileSync(log, 'utf8'))
  assert.equal(report.fixture, sha(data))
  assert.equal(report.final.generation, 2)
  assert.equal(report.final.project, 'notes')
  assert.equal(report.final.session, options.initial.session)
  assert.equal(report.final.pid, options.initial.pid)
  assert.deepEqual(report.checks, [{ phase: 'write' }])
  await assert.rejects(runInteractions(options), /EEXIST/)
})
test('no interaction report on host replacement, empty checks or failed UI actions', async t => {
  const { options, log } = setup(t)
  for (const overrides of [
    { apply: args => ({ ...options.apply(args), pid: 11 }) },
    { exercise: () => [] },
    {
      exercise: () => {
        throw Error('No contact')
      }
    },
    { apply: args => ({ ...options.apply(args), session: randomUUID() }) }
  ]) {
    await assert.rejects(runInteractions({ ...options, ...overrides }))
    assert(!existsSync(log))
  }
})
