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

// vx-bot/NOTE: Only saved reports from before the two-account handoff use the shorter suite. New builds always exercise both queues.
export const verifyTodoLaunches = (launches, { archived = false } = {}) => {
  const profile = (signed, probes) =>
    probes.map(([label, steps]) => ({ signed, label, steps }))
  const expected = [
    ...profile(false, [
      ['upgraded', 3],
      ['lost', 5],
      ['retry', 5],
      ['complete', 4],
      ['upload', 5],
      ['delete-stale', 4],
      ['conflict', 5],
      ['keep-shared', 4],
      ['save-offline', 5],
      ['offline-restart', 5],
      ['resume', 5],
      ['restart', 5]
    ]),
    ...profile(true, [
      ['north-offline', 11],
      ['switch', 12],
      ['south', 11],
      ['denied-403', 7],
      ['denied-401', 7],
      ['deadline', 6],
      ['unconfirmed', 7],
      ['locked', 3],
      ['resume', 7],
      ['restart', 7],
      ...(!archived
        ? [
            ['browser-resume', 7],
            ['browser-restart', 7]
          ]
        : [])
    ])
  ]
  assert.deepEqual(launches, expected)
  return launches.reduce((sum, { steps }) => sum + steps, 0)
}
