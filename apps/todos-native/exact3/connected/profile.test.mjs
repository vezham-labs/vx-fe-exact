import assert from 'node:assert/strict'
import test from 'node:test'

import {
  distances,
  keys,
  scrollSteps,
  taskWindow,
  verifySeries
} from './profile.mjs'

test('release scrolling targets a bounded window of known tasks at three distances', () => {
  const expected = new Map(
    Array.from({ length: 1000 }, (_, i) => ['Shared ' + (i + 1), i + 1])
  )
  const sample = {
    texts: ['Local workspace', 'Shared 39', 'Shared 40'],
    scroll_posted: 2
  }
  assert.deepEqual(taskWindow(sample, expected), {
    mounted: 2,
    first: 39,
    last: 40
  })
  for (const texts of [
    [],
    ['Shared 39', 'Shared 39'],
    ['Shared 1111'],
    Array.from(expected.keys())
  ])
    assert.throws(() => taskWindow({ ...sample, texts }, expected))
  assert.throws(() => taskWindow({ ...sample, scroll_posted: 0 }, expected))
  assert.equal(keys.length, 20)
  assert.deepEqual(distances, [36, 216, 880])
  for (const distance of distances) {
    const steps = scrollSteps(distance)
    assert.equal(steps.length, 60)
    assert.equal(new Set(steps).size, 60)
    assert.equal(steps.at(-1), 'scroll:tasks:' + distance * 60)
  }
})

test('optimized timings require three complete runs, increasing movement and valid samples', () => {
  const fixture = () =>
    Array.from({ length: 3 }, () => ({
      browser: '159',
      replay: { attempts: 3, lostReplies: 1, receipts: 1002, changes: 1002 },
      times: { webMs: 44, macMs: 52, pullMs: 28 },
      pages: { webMs: 11, macMs: 15 },
      web: {
        peakMounted: 12,
        processToPickerMs: 180,
        navigationToPickerMs: 37,
        scrollFrameP95Ms: 16,
        inputTwoFramesP95Ms: 26,
        sampledRssBytes: 39
      },
      mac: {
        launches: 11,
        launchMs: 22,
        peakRssBytes: 41,
        inputDispatchP95Ms: 0.05,
        scroll: distances.map((points, i) => ({
          points,
          first: [35, 221, 965][i],
          last: [46, 232, 976][i],
          dispatchP95Ms: 2,
          mounted: 12
        }))
      }
    }))
  verifySeries(fixture())
  assert.throws(() => verifySeries(fixture().slice(1)))
  for (const corrupt of [
    row => (row.browser = 'different'),
    row => row.mac.launches--,
    row => delete row.replay,
    row => row.replay.attempts--,
    row => row.replay.lostReplies--,
    row => row.replay.receipts++,
    row => row.replay.changes++,
    row => row.mac.scroll.pop(),
    row => (row.mac.scroll[0].last = 301),
    row => (row.mac.scroll[2].last = 801),
    row => (row.mac.scroll[1].dispatchP95Ms = NaN),
    row => (row.mac.inputDispatchP95Ms = -1),
    row => (row.web.peakMounted = 1000),
    row => (row.pages.macMs = 0),
    row => (row.times.webMs = Infinity)
  ]) {
    const rows = fixture()
    corrupt(rows[1])
    assert.throws(() => verifySeries(rows))
  }
})
