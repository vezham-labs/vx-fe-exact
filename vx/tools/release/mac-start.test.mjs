import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  checkLayout,
  schedule,
  startArchives,
  summarize
} from './mac-start-metrics.mjs'
import {
  readStartup,
  releaseSchedule,
  startScript,
  summarizeRelease
} from './mac-start-probe.mjs'

const rows = () =>
  schedule.map((client, i) => ({
    client,
    frameMs: 55,
    controlMs: 100 + i,
    editorMs: 115,
    firstInputMs: 140,
    edits: Array.from({ length: 20 }, (_, j) => 20 - j),
    peakRssBytes: 1024
  }))

test('each Mac editor starts first twice and has its own median and 20-input p95', () => {
  const samples = rows()
  for (const sample of samples)
    if (sample.client === 'todos') sample.frameMs = 80
  const result = summarize(samples)
  assert.deepEqual(
    schedule.filter((_, i) => i % 2 === 0),
    ['notes', 'todos', 'notes', 'todos']
  )
  assert.equal(result.todos.frameMs, 80)
  assert.equal(result.notes.frameMs, 55)
  assert.equal(result.notes.inputP95Ms, 19)
  assert.equal(result.todos.controlMs, 103.5)
})
test('a missing launch, failed edit or invalid process metric invalidates the run', () => {
  assert.throws(() => summarize(rows().slice(1)), /complete rounds/)
  for (const change of [
    { client: 'todos' },
    { edits: [1] },
    { edits: Array(20).fill(NaN) },
    { frameMs: -1 },
    { firstInputMs: 114 },
    { controlMs: 120 },
    { peakRssBytes: 0 }
  ]) {
    const samples = rows()
    Object.assign(samples[0], change)
    assert.throws(() => summarize(samples))
  }
})
test('a control must intersect the window and be unique and visible', () => {
  const field = {
    testId: 'body',
    width: 20,
    height: 16,
    x: 10,
    y: 10,
    hidden: false
  }
  const check = (...nodes) =>
    checkLayout({ width: 80, height: 60, nodes }, 'body')
  check(field)
  assert.throws(() => check())
  assert.throws(() => check(field, field))
  for (const change of [
    { testId: 'other' },
    { width: 0 },
    { height: 0 },
    { x: -20 },
    { y: 60 },
    { hidden: true }
  ])
    assert.throws(() => check({ ...field, ...change }))
})

test('optimized startup requires both independent rollback receipts and cannot silently use development bundles', t => {
  const dir = () => {
    const path = mkdtempSync(join(tmpdir(), 'vx-start-test-'))
    t.after(() => rmSync(path, { recursive: true, force: true }))
    return path
  }
  const env = {
    VX_TODOS_MAC_ARCHIVE: dir(),
    VX_TODOS_MAC_ARCHIVE_SHA256: 'a'.repeat(64),
    VX_NOTES_MAC_ARCHIVE: dir(),
    VX_NOTES_MAC_ARCHIVE_SHA256: 'b'.repeat(64)
  }
  const release = ['--release']
  assert.equal(startArchives(env, []), undefined)
  assert.deepEqual(startArchives(env, release), {
    todos: {
      dir: env.VX_TODOS_MAC_ARCHIVE,
      expected: env.VX_TODOS_MAC_ARCHIVE_SHA256
    },
    notes: {
      dir: env.VX_NOTES_MAC_ARCHIVE,
      expected: env.VX_NOTES_MAC_ARCHIVE_SHA256
    }
  })
  for (const key of Object.keys(env))
    assert.throws(() => startArchives({ ...env, [key]: undefined }, release))
  assert.throws(() =>
    startArchives(
      { ...env, VX_TODOS_MAC_ARCHIVE_SHA256: env.VX_NOTES_MAC_ARCHIVE_SHA256 },
      release
    )
  )
  assert.throws(() =>
    startArchives({ ...env, GITHUB_ACTIONS: 'true' }, release)
  )
  assert.throws(() => startArchives(env, ['--wrong']))
  const args = ['--current-api']
  const current = {
    ...env,
    TODO_PREVIOUS_API_BIN: join(env.VX_TODOS_MAC_ARCHIVE, 'previous'),
    VX_MAC_API_REPORT: join(env.VX_TODOS_MAC_ARCHIVE, 'compatibility.json'),
    VX_MAC_API_REPORT_SHA256: 'c'.repeat(64)
  }
  assert.deepEqual(startArchives(current, release), startArchives(env, release))
  assert.deepEqual(startArchives(current, args).compatibility, {
    originalApi: current.TODO_PREVIOUS_API_BIN,
    file: current.VX_MAC_API_REPORT,
    expected: current.VX_MAC_API_REPORT_SHA256
  })
  for (const patch of [
    { TODO_PREVIOUS_API_BIN: undefined },
    { TODO_PREVIOUS_API_BIN: './previous' },
    { VX_MAC_API_REPORT: 'relative' },
    { VX_MAC_API_REPORT_SHA256: 'unverified' },
    { GITHUB_ACTIONS: 'true' }
  ])
    assert.throws(() => startArchives({ ...current, ...patch }, args))
  assert.throws(() => startArchives(current, [...release, ...args]))
})

const draft = 'f1234567890123456789'
test('release probes exercise both editors and check the complete unsaved draft', () => {
  for (const client of ['todos', 'notes']) {
    const control = startScript(client, 'control', draft)
    assert(control.steps.every(step => step.startsWith('wait-for:')))
    const field = client === 'todos' ? 'new-todo' : 'body'
    const inputs = phase =>
      startScript(client, phase, draft).steps.filter(step =>
        step.startsWith('type:')
      )
    const first = startScript(client, 'firstEdit', draft)
    const series = startScript(client, 'series', draft)
    assert.deepEqual(inputs('firstEdit'), ['type:' + field + ':f'])
    assert.deepEqual(
      inputs('series'),
      Array.from(draft, (_, i) => 'type:' + field + ':' + draft.slice(0, i + 1))
    )
    assert(first.expected.includes('f'))
    assert(series.expected.includes(draft))
    assert.equal(
      series.steps.filter(step => step.startsWith('press:')).length,
      1
    )
  }
  assert.throws(() => startScript('todos', 'series', 'x;press:submit'))
})

test('a valid host script must also confirm the expected draft, timing and memory', () => {
  const script = startScript('todos', 'series', draft)
  const usage = '  82000 maximum resident set size'
  const report = {
    texts: script.expected,
    launch_ms: 100,
    script: {
      steps: script.steps.length,
      missed: [],
      timing: 'host',
      median_ms: 0.1,
      p95_ms: 0.2,
      max_ms: 0.4
    }
  }
  const read = (row, resource = usage, elapsed = 200) =>
    readStartup(row, script, resource, elapsed)
  assert.equal(read(report).peakRssBytes, 82000)
  for (const delta of [
    { texts: script.expected.slice(0, -1) },
    { texts: [draft] },
    { texts: script.expected.join(' ') },
    { launch_ms: -1 },
    { transport: {} },
    { script: { ...report.script, missed: ['new-todo'] } },
    { script: { ...report.script, timeouts: ['ready'] } },
    { script: { ...report.script, steps: 4 } }
  ]) {
    assert.throws(() => read({ ...report, ...delta }))
  }
  assert.throws(() => read(report, ''))
  assert.throws(() => read(report, usage, NaN))
})

test('every optimized checkpoint uses a separate sample in each of the four rotations', () => {
  const data = releaseSchedule.map(({ client, phase }, i) => ({
    client,
    phase,
    steps: startScript(client, phase, draft).steps.length,
    peakRssBytes: 1024,
    elapsedMs: 100 + i,
    hostLaunchMs: 50,
    dispatchP95Ms: 0.5
  }))
  assert.equal(data.length, 24)
  const { todos, notes } = summarizeRelease(data)
  assert.equal(todos.controlProbeMs, 110.5)
  assert.equal(notes.seriesProbeMs, 112.5)
  assert.equal(notes.firstEditProbeMs, 111.5)
  assert.throws(() => summarizeRelease(data.slice(1)))
  for (const change of [
    { phase: 'firstEdit' },
    { steps: 1 },
    { peakRssBytes: 0 },
    { elapsedMs: NaN },
    { dispatchP95Ms: -1 }
  ]) {
    assert.throws(() =>
      summarizeRelease([{ ...data[0], ...change }, ...data.slice(1)])
    )
  }
})
