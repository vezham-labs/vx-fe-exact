import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'

import { p95 } from '../native/browser-measure.mjs'
import { archiveOptions } from './exact3-archive.mjs'

export const startArchives = (env, args) => {
  if (args.length === 0) return
  const current = args[0] === '--current-api'
  assert.deepEqual(args, [current ? '--current-api' : '--release'])
  const read = name =>
    archiveOptions(
      {
        GITHUB_ACTIONS: env.GITHUB_ACTIONS,
        VX_MAC_ARCHIVE: env['VX_' + name + '_MAC_ARCHIVE'],
        VX_MAC_ARCHIVE_SHA256: env['VX_' + name + '_MAC_ARCHIVE_SHA256']
      },
      '--replay'
    )
  const todos = read('TODOS')
  const notes = read('NOTES')
  assert.notEqual(
    todos.expected,
    notes.expected,
    'Select one trusted archive per product'
  )
  if (!current) return { todos, notes }
  const originalApi = env.TODO_PREVIOUS_API_BIN
  const file = env.VX_MAC_API_REPORT
  const expected = env.VX_MAC_API_REPORT_SHA256
  assert(originalApi && isAbsolute(originalApi), 'Set TODO_PREVIOUS_API_BIN')
  assert(file && isAbsolute(file), 'Set VX_MAC_API_REPORT')
  assert.match(expected, /^[a-f0-9]{64}$/, 'Set VX_MAC_API_REPORT_SHA256')
  return { todos, notes, compatibility: { originalApi, file, expected } }
}

// vx-bot/NOTE: Each client goes first twice. Four runs per app show variation without claiming a tail distribution for startup.
export const schedule = [
  'notes',
  'todos',
  'todos',
  'notes',
  'notes',
  'todos',
  'todos',
  'notes'
]
export const checkLayout = ({ nodes, width, height }, testId) => {
  assert.equal(nodes.length, 1, testId)
  const node = nodes[0]
  assert.equal(node.testId, testId)
  assert.equal(node.hidden, false, testId)
  assert(
    [node.width, node.height, width, height].every(
      n => Number.isFinite(n) && n > 0
    ),
    testId
  )
  assert(
    node.x < width &&
      node.y < height &&
      node.x + node.width > 0 &&
      node.y + node.height > 0,
    testId
  )
}

export const summarize = rows => {
  assert.deepEqual(
    rows.map(row => row.client),
    schedule,
    'Expected four complete rounds'
  )
  const keys = [
    'frameMs',
    'controlMs',
    'editorMs',
    'firstInputMs',
    'inputP95Ms',
    'peakRssBytes'
  ]
  const samples = rows.map(row => {
    assert.equal(row.edits.length, 20, 'Incomplete input sequence')
    const sample = { ...row, inputP95Ms: p95(row.edits) }
    assert(
      keys.every(key => Number.isFinite(sample[key]) && sample[key] > 0),
      'Invalid measurement'
    )
    assert(Number.isSafeInteger(sample.peakRssBytes))
    assert(
      row.controlMs <= row.editorMs &&
        row.editorMs <= row.firstInputMs &&
        row.frameMs <= row.firstInputMs,
      'Inconsistent timing'
    )
    return sample
  })
  const summary = client =>
    Object.fromEntries(
      keys.map(key => {
        const values = samples
          .filter(row => row.client === client)
          .map(row => row[key])
          .sort((a, b) => a - b)
        return [key, (values[1] + values[2]) / 2]
      })
    )
  return { todos: summary('todos'), notes: summary('notes') }
}
