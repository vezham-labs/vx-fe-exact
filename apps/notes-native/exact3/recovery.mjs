import assert from 'node:assert/strict'

// vx-bot/NOTE: Require each validated probe, including both sides of the migration and the interrupted first edit.
export const verifyNotesLaunches = launches => {
  const expected = [
    ['read-only', 3],
    ['compact', 9],
    ['first-save', 8],
    ['upgrade', 8],
    ['resume', 5],
    ['skipped', 8],
    ['future', 3],
    ['foreign', 3],
    ['ordinary-revision', 3],
    ['create', 9],
    ['trash', 5],
    ['restore', 9]
  ]
  assert.deepEqual(
    launches,
    expected.map(([label, steps]) => ({ label, steps }))
  )
  return launches.reduce((total, probe) => total + probe.steps, 0)
}
