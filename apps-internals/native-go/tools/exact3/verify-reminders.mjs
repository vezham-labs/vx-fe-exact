import assert from 'node:assert/strict'

import { macCatalog } from './projects.mjs'
import { withPreview } from './session.mjs'
import { edit, sources } from './source.mjs'

const catalog = macCatalog()
const project = 'reminders'
const report = await withPreview(
  async ({ first, initial, build, publish, send, waitFor }) => {
    const test = async (title, message) => {
      await waitFor([title, '0 left', 'Add your first reminder.'])
      await send('type', { testId: 'new-reminder', text: 'Book train' })
      await send('press', { testId: 'add' })
      await waitFor([title, 'Book train', '1 left', message])
    }
    await test('Reminders', 'Reminder added.')
    const changed = {
      ...initial,
      'app.contract': edit(
        initial['app.contract'],
        'text "Reminders"',
        'text "Lab reminders"'
      )
    }
    const view = await publish(project, build(changed))
    assert.notEqual(view.plan, first.data.plan)
    assert.equal(view.ibc, first.data.ibc)
    await test('Lab reminders', 'Reminder added.')
    const revised = {
      ...changed,
      'rules/index.ts': edit(
        changed['rules/index.ts'],
        'Reminder added.',
        'Saved by the lab.'
      )
    }
    const logic = await publish(project, build(revised))
    assert.equal(logic.plan, view.plan)
    assert.notEqual(logic.ibc, view.ibc)
    await test('Lab reminders', 'Saved by the lab.')
    await publish('todos', build(sources('todos', catalog)))
    await waitFor(['My tasks', '0 items left'])
    await publish('notes', build(sources('notes', catalog)))
    await waitFor(['Vezham Notes', '0 notes'])
    await publish(project, first)
    await waitFor(['Reminders', '0 left', 'Add your first reminder.'])
    return { products: 3, contractChanged: true, typescriptChanged: true }
  },
  { project, catalog }
)
assert.equal(report.generation, 5)
console.log(
  'PASS Reminders, Contract, TypeScript, Todos, Notes, fresh Reminders',
  JSON.stringify(report)
)
