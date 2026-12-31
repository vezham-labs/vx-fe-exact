import assert from 'node:assert/strict'

// vx-bot/NOTE: The caller selects the required scope before opening any reports.
// A missing third receipt must never turn a stable check into an RC.6 replay.
export const pilots = Object.freeze(['todos', 'notes'])
export const cohort = Object.freeze([...pilots, 'crm'])
export const selected = env => {
  assert([undefined, '1'].includes(env.VX_STABLE_COHORT))
  return env.VX_STABLE_COHORT === '1' ? cohort : pilots
}

export const crmInputs = Object.freeze([
  'app.contract',
  'app.json',
  'app.ts',
  'controls.contract',
  'rules/index.ts',
  'ui.contract'
])
