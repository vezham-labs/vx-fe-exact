import { describe, expect, it } from 'vitest'

import { createList, remaining, updateList } from '../src'

describe('todo list', () => {
  it('ignores blank input and trims titles without changing the initial list', () => {
    const empty = createList()
    expect(updateList(empty, { type: 'add', title: '   ' })).toBe(empty)

    const list = updateList(empty, { type: 'add', title: '  Buy milk  ' })
    expect(list.items).toEqual([{ id: '1', title: 'Buy milk', done: false }])
    expect(empty.items).toEqual([])
    expect(createList()).toEqual(empty)
  })

  it('renames only the selected task and preserves its completion and identity', () => {
    const add = { type: 'add', title: 'Read' } as const
    const pair = updateList(updateList(createList(), add), add)
    const checked = updateList(pair, { type: 'check', id: '1', done: true })
    const rename = { type: 'rename', id: '1' } as const
    expect(updateList(checked, { ...rename, title: '   ' })).toBe(checked)

    const renamed = updateList(checked, { ...rename, title: '  Read more  ' })
    expect(renamed.items).toEqual([
      { id: '1', title: 'Read more', done: true },
      { id: '2', title: 'Read', done: false }
    ])
    expect(remaining(renamed)).toBe(1)
    expect(renamed.nextId).toBe(checked.nextId)
    expect(checked.items[0].title).toBe('Read')
  })

  it('tracks repeated titles independently and never recycles a deleted ID', () => {
    const add = { type: 'add', title: 'Read' } as const
    const pair = updateList(updateList(createList(), add), add)
    const checked = updateList(pair, { type: 'check', id: '1', done: true })
    expect(remaining(pair)).toBe(2)
    expect(remaining(checked)).toBe(1)
    expect(checked.items[1].done).toBe(false)

    const reopened = updateList(checked, {
      type: 'check',
      id: '1',
      done: false
    })
    expect(remaining(reopened)).toBe(2)

    const one = updateList(checked, { type: 'delete', id: '1' })
    expect(remaining(one)).toBe(1)
    const next = updateList(one, add)
    expect(next.items.map(todo => todo.id)).toEqual(['2', '3'])
    expect(remaining(updateList(next, { type: 'delete', id: '1' }))).toBe(2)
  })
})
