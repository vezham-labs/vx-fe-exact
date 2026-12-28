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

// vx-bot/NOTE: New runs require the invalid access page, storage failures and both queues. Only the report reader selects an older sequence.
export const verifyTodoLaunches = (launches, suite = 'integrity') => {
  assert(
    ['integrity', 'admission', 'storage', 'handoff', 'original'].includes(suite)
  )
  const checksAccess = suite === 'integrity' || suite === 'admission'
  const profile = (signed, probes) =>
    probes.map(([label, steps]) => ({ signed, label, steps }))
  const expected = [
    ...profile(false, [
      ...(checksAccess || suite === 'storage'
        ? [
            ['foreign-table', 3],
            ['ordinary-scope', 3],
            ['trailing-data', 3],
            ['invalid-utf8', 3]
          ]
        : []),
      ...(suite === 'integrity' ? [['duplicate-operation', 3]] : []),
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
      ...(checksAccess ? [['invalid-proof', 4]] : []),
      ['switch', 12],
      ['south', 11],
      ['denied-403', 7],
      ['denied-401', 7],
      ['deadline', 6],
      ['unconfirmed', 7],
      ['locked', 3],
      ['resume', 7],
      ['restart', 7],
      ...(suite !== 'original'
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
