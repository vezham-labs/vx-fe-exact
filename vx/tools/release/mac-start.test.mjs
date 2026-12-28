import assert from 'node:assert/strict'
import { test } from 'node:test'

import { checkLayout, schedule, summarize } from './mac-start-metrics.mjs'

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
