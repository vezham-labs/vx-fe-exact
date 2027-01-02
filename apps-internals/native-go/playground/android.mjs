import assert from 'node:assert/strict'

import { androidInteraction } from '../../../vx/tools/native-kit/testing/interaction-android.mjs'

export const exercise = androidInteraction(
  'playground',
  async ({ press, expect, capture, type, has, load }) => {
    expect('Native Playground', 'Task editor')
    // vx-bot/NOTE: The first Android frame can move as insets settle. Read again
    // until the checkbox is stationary, then tap once and confirm the native state.
    let bounds = has('select')?.bounds
    for (let read = 0; read < 4; read++) {
      await load()
      const pin = has('select')
      if (pin?.bounds && bounds === pin.bounds && pin.enabled === 'true') break
      bounds = pin?.bounds
      assert(read < 3, 'Pin task did not settle')
    }
    assert.equal(has('select').checked, 'false')
    await press('select', 'Pin task')
    assert.equal(has('select')?.checked, 'true', 'Pin task did not toggle')
    await type('title', 'Add a task name', 'Review notes')
    await press('save', 'Save task', 'Saved')
    expect('Pinned', 'Review notes')
    capture('editor')
    await press('people', 'People', '3 people')
    await press('reverse', 'A – Z', 'Z – A')
    await press('person-2', 'Maya Ravi', 'Selected')
    expect('Maya Ravi')
    capture('people')
    await press('states', 'States', 'Loading tasks')
    await press('error', 'Error', 'Could not save')
    await press('feedback-action', 'Retry', 'All changes are saved.')
    capture('feedback')
    await press('profile', 'Account', 'Connected')
    await press('network', 'Go offline', 'Offline')
    await press('locale', 'தமிழ்', 'கூறுகளின் காட்சி')
    await press('locale', 'English', 'Native Playground')
    await press('form', 'Form', 'Pinned')
    expect('Review notes', 'Saved')
    await press(
      'reset',
      'Reset',
      'Examples use temporary data. Reload to start over.'
    )
    capture('returned')
  }
)
