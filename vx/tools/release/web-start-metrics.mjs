import assert from 'node:assert/strict'

export const clients = [
  'todos-react',
  'notes-exact3',
  'notes-react',
  'todos-exact3'
]
// vx-bot/NOTE: Rotate which client starts each round. Run a single browser at a time.
export const schedule = clients.flatMap((_, i) => [
  ...clients.slice(i),
  ...clients.slice(0, i)
])
const fields = [
  'paintMs',
  'controlMs',
  'launchMs',
  'editorMs',
  'inputP95Ms',
  'rssBytes'
]
const median = data => {
  const sorted = data.toSorted((a, b) => a - b)
  const middle = sorted.length / 2
  return (sorted[middle - 1] + sorted[middle]) / 2
}

export const summarize = rows => {
  assert.deepEqual(
    rows.map(row => row.client),
    schedule,
    'Expected four complete rotations'
  )
  assert.equal(
    new Set(rows.map(row => row.browser)).size,
    1,
    'Chrome version changed'
  )
  assert.equal(
    new Set(rows.map(row => row.pid)).size,
    rows.length,
    'Reused Chrome process'
  )
  for (const row of rows) {
    assert(Number.isSafeInteger(row.pid) && row.pid > 0 && row.browser)
    assert(
      row.type === 'navigate' &&
        row.transferSize > 0 &&
        row.workerStart === 0 &&
        row.redirectCount === 0,
      'Expected a fresh navigation'
    )
    assert(
      fields.every(k => Number.isFinite(row[k]) && row[k] > 0),
      'Invalid measurement'
    )
    assert(
      row.controlMs <= row.launchMs && row.launchMs <= row.editorMs,
      'Inconsistent timing'
    )
  }
  return Object.fromEntries(
    clients.map(client => {
      const samples = rows.filter(row => row.client === client)
      return [
        client,
        Object.fromEntries(
          fields.map(k => [k, median(samples.map(row => row[k]))])
        )
      ]
    })
  )
}
