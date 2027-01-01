import { androidInteraction } from '../../../vx/tools/native-kit/testing/interaction-android.mjs'

export const exercise = androidInteraction(
  'playground',
  async ({ press, expect, capture, type }) => {
    expect('Native Playground', 'Task editor')
    await press('select', 'Pin task')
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
