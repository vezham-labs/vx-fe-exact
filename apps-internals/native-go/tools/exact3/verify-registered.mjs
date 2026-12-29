import assert from 'node:assert/strict'

import { withPreview } from './session.mjs'
import { edit, sources } from './source.mjs'

export const verifyRegistered = async ({
  catalog,
  write,
  read,
  view,
  rules
}) => {
  const project = 'check-ins'
  const report = await withPreview(
    async ({ first, build, publish, reject, send, waitFor }) => {
      const count = async (heading, value) => {
        await waitFor([heading, 'Count: 0'])
        await send('press', { testId: 'add' })
        await waitFor([heading, 'Count: ' + value])
      }
      const reload = (name = project) =>
        publish(name, build(sources(name, catalog)))
      await count('My check ins', 1)
      await reject({ ...first.data, generation: 1, project: 'unregistered' })
      await waitFor(['My check ins', 'Count: 1'])
      write(view, edit(read(view), 'My check ins', 'Daily check ins'))
      const label = await reload()
      assert.notEqual(label.plan, first.data.plan)
      assert.equal(label.ibc, first.data.ibc)
      await count('Daily check ins', 1)
      write(rules, edit(read(rules), 'value + 1', 'value + 7'))
      const logic = await reload()
      assert.equal(logic.plan, label.plan)
      assert.notEqual(logic.ibc, label.ibc)
      await count('Daily check ins', 7)
      await reload('calendar')
      await count('Calendar', 1)
      await reload('todos')
      await waitFor(['My tasks', '0 items left'])
      await reload('notes')
      await waitFor(['Vezham Notes', '0 notes'])
      await reload()
      await count('Daily check ins', 7)
      return { products: 4, refusals: 1 }
    },
    { project, catalog }
  )
  assert.equal(report.generation, 6)
  console.log(
    'PASS generated Mac previews and shared edits in one Native Go process',
    JSON.stringify(report)
  )
}
