import assert from 'node:assert/strict'
import { test } from 'node:test'

import { hash } from '../native-kit/exact3-payload.mjs'
import {
  androidRss,
  androidStats,
  coldLaunch,
  visibleStartup
} from './android-start.mjs'

const bundle = 'app.vezham.notes.exact3'
const activity = bundle + '/exact.android.ExactActivity'
const timing = ms =>
  [
    'Starting: Intent { cmp=' + activity + ' }',
    'Status: ok',
    'LaunchState: COLD',
    'Activity: ' + activity,
    'TotalTime: ' + ms,
    'WaitTime: 8000',
    'Complete'
  ].join('\n')

test('Android uses the exact cold activity duration and reads RSS for that process', () => {
  const output = timing(345)
  assert.equal(coldLaunch(output, bundle), 345)
  for (const modified of [
    output.replace('COLD', 'WARM'),
    output.replace('ok', 'error'),
    output.replace('Activity: ', 'Activity: wrong/'),
    output.replace('Complete', 'TotalTime: 42\nComplete'),
    timing(0)
  ])
    assert.throws(() => coldLaunch(modified, bundle))
  const text =
    '** MEMINFO in pid 42 [' +
    bundle +
    '] **\n TOTAL PSS:   1024   TOTAL RSS:  49000   TOTAL SWAP PSS: 20'
  assert.equal(androidRss(text, '42', bundle), 49000)
  assert.throws(() => androidRss(text, '41', bundle))
  assert.throws(() => androidRss(text.replace('RSS', 'PSS'), '42', bundle))
})

test('Android checks visible labels within the verified app package', () => {
  const xml = (name, labels) =>
    labels
      .map(
        text =>
          '<node text="' +
          text +
          '" package="' +
          name +
          '" bounds="[0,3][180,49]"/>'
      )
      .join('')
  const valid = xml(bundle, ['1 note', 'On this device', 'Vezham Notes'])
  assert(visibleStartup(valid, 'notes', bundle))
  assert(!visibleStartup(valid.replace('1 note', '0 notes'), 'notes', bundle))
  assert(!visibleStartup(valid.replace('[180,49]', '[0,3]'), 'notes', bundle))
  assert(!visibleStartup(valid, 'notes', 'other'))
  const t = 'app.vezham.todos.exact3.connected'
  assert(
    visibleStartup(xml(t, ['Choose a workspace', 'Signed out']), 'todos', t)
  )
})

test('Android reports need six distinct launches and the original durations', () => {
  const rows = [950, 100, 200, 300, 400, 500].map((totalTimeMs, i) => ({
    label: i ? 'repeat-' + i : 'first',
    am: timing(totalTimeMs),
    totalTimeMs,
    rssKiB: 1024 + i,
    pid: String(40 + i),
    uiSHA256: hash('same content')
  }))
  assert.deepEqual(androidStats(rows, bundle), {
    firstMs: 950,
    repeatMedianMs: 300,
    repeatMinMs: 100,
    repeatMaxMs: 500,
    maxObservedRssKiB: 1029
  })
  assert.throws(() => androidStats(rows.slice(0, -1), bundle))
  for (const change of [
    { pid: '41' },
    { totalTimeMs: 1 },
    { rssKiB: 0 },
    { uiSHA256: 'x' }
  ])
    assert.throws(() =>
      androidStats([{ ...rows[0], ...change }, ...rows.slice(1)], bundle)
    )
})
