import assert from 'node:assert/strict'

export const verifyProbe = (report, steps, resourceUsage) => {
  const { script } = report
  assert(!Object.hasOwn(report, 'transport'))
  assert.deepEqual(script.missed, [])
  assert.equal(script.steps, steps.length)
  assert.equal(script.timing, 'host')
  assert(
    [script.median_ms, script.p95_ms, script.max_ms].every(
      n => Number.isFinite(n) && n >= 0
    )
  )
  assert(script.median_ms <= script.p95_ms && script.p95_ms <= script.max_ms)
  const match = resourceUsage.match(
    /^\s*(\d+)\s+maximum resident set size\s*$/m
  )
  assert(match, 'Missing process RSS from /usr/bin/time')
  const peakRssBytes = Number(match[1])
  assert(Number.isSafeInteger(peakRssBytes) && peakRssBytes > 0)
  return peakRssBytes
}
