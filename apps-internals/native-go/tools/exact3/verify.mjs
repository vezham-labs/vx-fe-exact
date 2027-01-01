import assert from 'node:assert/strict'

import { withPreview } from './session.mjs'
import { edit, sources } from './source.mjs'

const report = await withPreview(
  async ({
    first,
    initial,
    publish,
    build,
    reject: expectRejection,
    send,
    waitFor
  }) => {
    let refusals = 0
    const reject = async (...args) => {
      await expectRejection(...args)
      refusals++
    }
    const type = (testId, text) => send('type', { testId, text })
    const press = testId => send('press', { testId })
    const empty = async heading => {
      const texts = await waitFor([
        heading,
        '0 items left',
        'Your list is clear. Add a task to get started.'
      ])
      for (const old of ['Desk', 'Team Desk', 'Note One', 'Vezham Notes'])
        assert(!texts.includes(old))
    }
    const todo = async title => {
      await type('new-todo', 'Desk')
      await press('add')
      await waitFor([title, '1 item left'])
    }
    await empty('My tasks')
    await todo('Desk')
    const next = { ...first.data, project: 'todos', generation: 1 }
    await reject({ ...next, version: 2 })
    await reject({ ...next, engine: 'unreviewed' })
    await reject({ ...next, generation: 2 })
    await reject({ ...next, project: 'inventory' })
    await reject({ ...next, sites: '' })
    const damaged = Buffer.from(next.sites, 'base64')
    damaged[damaged.length - 1] ^= 1
    await reject({ ...next, sites: damaged.toString('base64') })
    await reject(next, 'notes')
    await reject(next, 'todos', '0'.repeat(64))
    await waitFor(['My tasks', '1 item left', 'Desk'])
    console.log(
      'PASS Rejected',
      refusals,
      'incompatible updates with the existing task intact'
    )

    assert.throws(
      () =>
        build({
          ...initial,
          'app.contract':
            'component Invalid:\n  view:\n    text missingPreviewLabel\n'
        }),
      error =>
        error.status === 1 && error.stderr?.includes('missingPreviewLabel')
    )
    await waitFor(['My tasks', '1 item left', 'Desk'])
    console.log('PASS Invalid Contract kept the previous preview active')
    const renamed = {
      ...initial,
      'app.contract': edit(
        initial['app.contract'],
        'text "My tasks"',
        'text "Review tasks"'
      )
    }
    const label = build(renamed)
    assert.notEqual(label.data.plan, first.data.plan)
    assert.equal(label.data.ibc, first.data.ibc)
    assert.notEqual(label.data.sites, next.sites)
    await reject({ ...next, sites: label.data.sites })
    const old = await publish('todos', label)
    await empty('Review tasks')
    await todo('Desk')
    await reject(old)
    await waitFor(['Review tasks', '1 item left', 'Desk'])
    console.log('PASS Contract update and replay rejection')

    const core = renamed['todo-core.ts']
    const modified = core.replace(
      'const title = action.title.trim()',
      "const title = 'Team ' + action.title.trim()"
    )
    assert.notEqual(core, modified)
    const logic = build({ ...renamed, 'todo-core.ts': modified })
    assert.equal(logic.data.plan, label.data.plan)
    assert.notEqual(logic.data.ibc, label.data.ibc)
    await publish('todos', logic)
    await empty('Review tasks')
    await todo('Team Desk')
    console.log('PASS Shared TypeScript update')

    const notes = build(sources('notes'))
    await publish('notes', notes)
    const library = await waitFor(['Vezham Notes', '0 notes'])
    assert(!library.includes('Team Desk'))
    await press('new')
    await type('title', 'Note One')
    await press('save')
    await waitFor(['1 note', 'Note One'])
    await press('trash-1')
    await waitFor(['0 notes'])
    await press('trash')
    await waitFor(['Note One'])
    await press('restore-1')
    await waitFor(['0 notes'])
    await press('all')
    await waitFor(['1 note', 'Note One'])
    console.log('PASS Created, trashed and restored an in-memory note')
    await publish('todos', first)
    await empty('My tasks')
    await todo('Desk')
    await publish('notes', notes)
    assert(!(await waitFor(['Vezham Notes', '0 notes'])).includes('Note One'))
    await publish('todos', first)
    await empty('My tasks')
    console.log(
      'PASS Returned to fresh Todos and Notes sessions in the same window'
    )
    assert.equal(refusals, 10)
    return { refusals, compileErrors: 1 }
  }
)
assert.equal(report.generation, 6)
console.log('PASS Single Exact 3 AppKit host', JSON.stringify(report))
