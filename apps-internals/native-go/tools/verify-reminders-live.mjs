import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { cachedCompiler } from './lab/compiler.mjs'
import { checkNotes, checkReminders } from './lab/probe.mjs'
import { fixture } from './lab/source.mjs'
import { hash, home } from './previews.mjs'
import { clientFor, startWorker } from './worker.mjs'

const project = process.argv[2] ?? 'reminders'
assert(['notes', 'reminders'].includes(project))
const output = join(home, 'dist/macos')
const app = join(output, 'NativeGo.app')
const exe = join(app, 'Contents/MacOS/NativeGo')
const report = join(output, project + '-live-passed.json')
rmSync(report, { force: true })
execFileSync('codesign', ['--verify', '--strict', '--deep', app])
const client = clientFor(join(app, 'Contents/Resources/PreviewClient.json'))
const digest = hash(readFileSync(exe))
const copy = fixture(project)
const temp = mkdtempSync(join(tmpdir(), 'vx-' + project + '-mac-'))
const file = join(temp, 'pair')
let child, worker, invite
let applied = 0
try {
  worker = await startWorker({
    project,
    client,
    compiler: process.env.VX_LAB_BAKER ? cachedCompiler() : undefined,
    source: copy.source,
    interval: 0,
    onApplied: revision => {
      applied = revision
    },
    onInvite: ticket => {
      invite = ticket.code
    }
  })
  await worker.update()
  assert(invite)
  child = spawn(exe, [], {
    env: {
      PATH: process.env.PATH,
      EXACT_AGENT: '1',
      VX_GO_TEST: '1',
      VX_GO_TEST_PAIR: file,
      HOME: temp,
      TMPDIR: temp
    },
    stdio: ['pipe', 'pipe', 'inherit', 'pipe'],
    timeout: 170000
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const ask = async op => {
    if (op) child.stdin.write(JSON.stringify(op) + '\n')
    const { done, value } = await lines.next()
    assert(!done, 'Mac preview exited early')
    const result = JSON.parse(value)
    assert(!result.error, result.error)
    return result
  }
  assert.equal((await ask()).pid, child.pid)
  writeFileSync(file, invite, { mode: 0o600 })
  child.stdio[3].write(Buffer.from([254]))
  assert((await ask()).pairing)
  rmSync(file, { force: true })
  const settle = async () =>
    assert((await ask({ op: 'clock', data: true })).settled)
  const node = async id =>
    (await ask({ op: 'tree' })).nodes.find(
      n => !n.inactive && n.props.testId === id
    )
  let confirmed = 0
  const control = async (path, args) => {
    if (path === '/status') {
      if (!applied) return { confirmed: 0 }
      const state = await ask({ op: 'state' })
      assert.equal(state.pid, child.pid)
      assert.equal(state.sessions, 1)
      if (state.project === project && /^Live [1-4]$/.test(state.live))
        confirmed = Number(state.live.slice(5))
      assert.notEqual(state.live, 'Compile error')
      return { confirmed }
    }
    assert.equal(path, '/advance')
    assert.equal(args.next, confirmed)
    copy.advance(args.next)
    await worker.update()
  }
  const verify = project === 'notes' ? checkNotes : checkReminders
  const result = await verify({
    ask,
    node,
    settle,
    control,
    check: () => assert.equal(child.exitCode, null),
    resize: width => ask({ op: 'tap', resize: [width, 720] })
  })
  assert.equal(confirmed, 4)
  assert.equal(hash(readFileSync(exe)), digest)
  assert.deepEqual(copy.versions[3], copy.versions[0])
  const evidence = {
    platform: 'macos',
    project,
    pid: child.pid,
    binarySHA256: digest,
    ...result,
    confirmed,
    source: copy.versions,
    passedAt: new Date().toISOString()
  }
  writeFileSync(report, JSON.stringify(evidence, null, 2) + '\n')
  console.log(
    'Verified live ' + project,
    result.counts,
    result.editor.layouts.map(l => l.width)
  )
} finally {
  child?.stdin.end()
  await worker?.close()
  copy.close()
  rmSync(temp, { recursive: true, force: true })
}
