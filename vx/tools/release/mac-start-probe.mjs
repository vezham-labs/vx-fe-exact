import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { verifyProbe } from '../native-kit/exact3-script.mjs'
import { schedule } from './mac-start-metrics.mjs'

const phases = ['control', 'firstEdit', 'series']
export const releaseSchedule = schedule.flatMap(client =>
  phases.map(phase => ({ client, phase }))
)

export const startScript = (client, phase, draft) => {
  assert(['todos', 'notes'].includes(client) && phases.includes(phase))
  assert.match(draft, /^[0-9a-f]{20}$/)
  const notes = client === 'notes'
  const ready = notes ? 'ready' : 'signed-out'
  const control = notes ? 'new' : 'alice-north'
  const editor = notes ? 'body' : 'new-todo'
  const steps = [
    'wait-for:' + ready + ':15000',
    'wait-for:' + control + ':15000'
  ]
  const expected = notes
    ? ['On this device', 'New note', 'No notes here yet.']
    : ['Signed out', 'Alice · North']
  if (phase === 'control') return { steps, expected }
  steps.push('press:' + control)
  if (!notes) steps.push('wait-for:ready:15000')
  steps.push('wait-for:' + editor + ':15000')
  const value = phase === 'firstEdit' ? draft.slice(0, 1) : draft
  for (let i = 1; i <= value.length; i++)
    steps.push('type:' + editor + ':' + value.slice(0, i))
  return {
    steps,
    expected: notes
      ? ['New note', 'Save', 'Cancel', value]
      : ['Alice · North', '0 left · 0 queued · revision 0', value]
  }
}

export const readStartup = (report, script, usage, elapsedMs) => {
  const peakRssBytes = verifyProbe(report, script.steps, usage)
  assert.deepEqual(report.script.timeouts ?? [], [])
  assert(Array.isArray(report.texts), 'Expected the host text snapshot')
  assert(
    script.expected.every(text => report.texts.includes(text)),
    'Missing expected control, workspace or draft'
  )
  assert(
    !report.texts.includes(
      'Local storage unavailable. Check the database and reopen.'
    )
  )
  assert(Number.isFinite(report.launch_ms) && report.launch_ms > 0)
  assert(Number.isFinite(elapsedMs) && elapsedMs > 0)
  return {
    elapsedMs,
    peakRssBytes,
    hostLaunchMs: report.launch_ms,
    dispatchP95Ms: report.script.p95_ms,
    steps: script.steps.length
  }
}

// vx-bot/NOTE: Release hosts have no control socket. Stop the clock when Exact publishes its atomic report, before AppKit's exit delay.
export const probeStart = async (home, binary, extra, client, phase, draft) => {
  const script = startScript(client, phase, draft)
  const report = join(home, 'probe.json')
  const usage = join(home, 'time.txt')
  assert(!existsSync(report))
  const args = [
    '-l',
    '-o',
    usage,
    binary,
    '--exact-background',
    '--exact-settings-dir',
    join(home, 'settings'),
    '--exact-probe',
    report,
    '--exact-exit-after-probe',
    '--exact-script',
    script.steps.join(';')
  ]
  let elapsedMs
  const start = performance.now()
  const child = spawn('/usr/bin/time', args, {
    cwd: home,
    detached: true,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      PATH: process.env.PATH,
      HOME: home,
      CFFIXED_USER_HOME: home,
      TMPDIR: home,
      LC_ALL: 'C',
      EXACT_FEEDBACK: '0',
      ...extra
    }
  })
  const timer = setInterval(() => {
    if (elapsedMs === undefined && existsSync(report))
      elapsedMs = performance.now() - start
  }, 2)
  const timeout = setTimeout(() => {
    if (child.pid && child.exitCode === null && child.signalCode === null)
      process.kill(-child.pid, 'SIGKILL')
  }, 45000)
  try {
    const [status, signal] = await once(child, 'close')
    assert.equal(status, 0, 'Mac startup probe failed: ' + (signal ?? status))
    assert(
      elapsedMs !== undefined,
      'Probe was not observed before process exit'
    )
  } finally {
    clearInterval(timer)
    clearTimeout(timeout)
  }
  const sample = readStartup(
    JSON.parse(readFileSync(report, 'utf8')),
    script,
    readFileSync(usage, 'utf8'),
    elapsedMs
  )
  console.log(client, phase, Math.round(elapsedMs), 'ms')
  return { client, phase, ...sample }
}

export const summarizeRelease = rows => {
  assert.deepEqual(
    rows.map(({ client, phase }) => ({ client, phase })),
    releaseSchedule,
    'Expected all 24 optimized launches'
  )
  for (const row of rows) {
    const expected = startScript(row.client, row.phase, 'a'.repeat(20)).steps
    assert.equal(row.steps, expected.length)
    assert(Number.isSafeInteger(row.peakRssBytes) && row.peakRssBytes > 0)
    assert(
      [row.elapsedMs, row.hostLaunchMs].every(n => Number.isFinite(n) && n > 0)
    )
    assert(Number.isFinite(row.dispatchP95Ms) && row.dispatchP95Ms >= 0)
  }
  const median = values => {
    assert.equal(values.length, 4)
    const [, low, high] = values.sort((a, b) => a - b)
    return (low + high) / 2
  }
  const summarize = client => {
    const samples = rows.filter(row => row.client === client)
    const metric = (phase, key) =>
      median(samples.filter(row => row.phase === phase).map(row => row[key]))
    return {
      controlProbeMs: metric('control', 'elapsedMs'),
      firstEditProbeMs: metric('firstEdit', 'elapsedMs'),
      seriesProbeMs: metric('series', 'elapsedMs'),
      seriesDispatchP95Ms: metric('series', 'dispatchP95Ms'),
      seriesPeakRssBytes: metric('series', 'peakRssBytes')
    }
  }
  return { todos: summarize('todos'), notes: summarize('notes') }
}
