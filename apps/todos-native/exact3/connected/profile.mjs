import assert from 'node:assert/strict'

export const distances = [36, 216, 880]
export const keys = 'abcdefghijklmnopqrst'
export const scrollSteps = distance => {
  assert(distances.includes(distance))
  return Array.from(
    { length: 60 },
    (_, i) => 'scroll:tasks:' + distance * (i + 1)
  )
}

export const taskWindow = (report, expected) => {
  assert.equal(expected.size, 1000)
  assert(report.scroll_posted > 0, 'Mac did not post a scroll')
  const tasks = report.texts.filter(text =>
    /^(?:Browser|Desktop|Shared) \d+$/.test(text)
  )
  assert(
    tasks.length && tasks.length < expected.size,
    'Expected a window of tasks'
  )
  assert.equal(new Set(tasks).size, tasks.length)
  for (const title of tasks)
    assert(expected.has(title), 'Unknown task ' + title)
  const indices = tasks.map(title => expected.get(title))
  return {
    mounted: tasks.length,
    first: Math.min(...indices),
    last: Math.max(...indices)
  }
}

export const verifySeries = samples => {
  assert.equal(samples.length, 3)
  assert(
    samples.every(
      item => typeof item.browser === 'string' && item.browser.length > 0
    )
  )
  assert.equal(new Set(samples.map(item => item.browser)).size, 1)
  for (const { mac, web, times, pages, replay } of samples) {
    assert.deepEqual(replay, {
      attempts: 3,
      lostReplies: 1,
      receipts: 1002,
      changes: 1002
    })
    assert.deepEqual(
      mac.scroll.map(item => item.points),
      distances
    )
    assert.equal(mac.launches, 11)
    let end = 0
    for (const row of mac.scroll) {
      assert(
        row.first > end && row.last >= row.first && row.last <= 1000,
        'A larger scroll did not reach a later group'
      )
      assert(row.mounted > 0 && row.mounted <= row.last - row.first + 1)
      assert(Number.isFinite(row.dispatchP95Ms) && row.dispatchP95Ms >= 0)
      end = row.last
    }
    assert(
      end > 900,
      'Fast-scroll probe did not reach the final tenth of the list'
    )
    assert(web.peakMounted > 0 && web.peakMounted < 1000)
    assert(
      Number.isFinite(mac.inputDispatchP95Ms) && mac.inputDispatchP95Ms >= 0
    )
    for (const value of [
      times.webMs,
      times.macMs,
      times.pullMs,
      pages.webMs,
      pages.macMs,
      mac.launchMs,
      web.navigationToPickerMs,
      web.processToPickerMs,
      mac.peakRssBytes,
      web.scrollFrameP95Ms,
      web.inputTwoFramesP95Ms,
      web.sampledRssBytes
    ])
      assert(Number.isFinite(value) && value > 0)
  }
}
