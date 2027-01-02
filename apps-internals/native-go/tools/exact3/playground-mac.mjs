import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { withMacControl } from '../../../../vx/tools/native-kit/exact3-control.mjs'
import { prepare } from './build.mjs'
import { playground } from './playground.mjs'

const files = playground('macos')
const compile = prepare()
const dir = mkdtempSync('/private/tmp/vx-pg-')
try {
  const { binary } = compile(join(dir, 'preview'), files)
  await withMacControl(dir, binary, {}, async ({ send, waitFor }) => {
    const press = testId => send('press', { testId })
    const type = (testId, text) => send('type', { testId, text })
    await waitFor(['Native Playground', 'Task editor'])
    // vx-bot/NOTE: The next save only shows Pinned if this titleless draft was cleared.
    await press('select')
    await press('profile')
    await waitFor(['Workspace', 'Clear draft'])
    await press('forget')
    await press('form')
    await waitFor(['Task editor'])
    await type('title', 'Review   notes')
    await press('select')
    await press('save')
    await waitFor(['Saved', 'Pinned', 'Review notes'])
    await press('people')
    await waitFor(['3 people'])
    await press('reverse')
    await type('search', 'Maya')
    await waitFor(['1 person'])
    await press('person-2')
    await waitFor(['Selected', 'Maya Ravi'])
    await press('locale')
    await waitFor(['கூறுகளின் காட்சி', 'தேர்வு'])
    await press('locale')
    await press('states')
    await waitFor(['Loading tasks'])
    await press('error')
    await waitFor(['Could not save'])
    await press('feedback-action')
    await waitFor(['All changes are saved.'])
    await press('profile')
    await waitFor(['Workspace', 'Connected'])
    await press('network')
    await waitFor(['Offline'])
    await press('sign-out')
    await waitFor(['Signed out of the example account.'])
    await press('sign-in')
    await waitFor(['Maya Ravi'])
    await press('form')
    await waitFor(['Pinned', 'Review notes'])
    await press('reset')
    const final = await waitFor([
      'Examples use temporary data. Reload to start over.'
    ])
    assert(!final.includes('Review notes'))
    console.log(
      'PASS Playground AppKit save, selection, Tamil, retry, workspace, draft and reset'
    )
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
