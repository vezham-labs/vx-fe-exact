import {
  type TodoAction,
  type TodoList,
  createList,
  remaining,
  updateList
} from '@vx/todos'

import type { Answer, Sources } from './app.contract.d.ts'

export const grants = ''

export const createTodos = (): Sources => {
  let list: TodoList | undefined

  // vx-bot/NOTE: A live Contract edit may retain the last resource while recreating this module.
  // vx-bot/NOTE: Only the first queued write can seed the list from the retained snapshot.
  const apply = (snapshot: TodoList, action: TodoAction) => {
    list = updateList(
      list ?? { items: snapshot.items, nextId: snapshot.nextId },
      action
    )
    return { count: list.items.length }
  }

  return {
    todos: () => {
      const current = list ?? createList()
      return { ...current, remaining: remaining(current) }
    },
    addTodo: ([snapshot, title]) => apply(snapshot, { type: 'add', title }),
    renameTodo: ([snapshot, id, title]) =>
      apply(snapshot, { type: 'rename', id, title }),
    setDone: ([snapshot, id, done]) =>
      apply(snapshot, { type: 'check', id, done }),
    removeTodo: ([snapshot, id]) => apply(snapshot, { type: 'delete', id })
  }
}

const sources = createTodos()

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native)
