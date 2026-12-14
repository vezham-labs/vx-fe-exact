import { type TodoAction, createList, remaining, updateList } from '@vx/todos'

import type { Answer, Sources } from './app.contract.d.ts'

export const grants = ''

export const createTodos = (): Sources => {
  let list = createList()

  const apply = (action: TodoAction) => {
    list = updateList(list, action)
    return { count: list.items.length }
  }

  return {
    todos: () => ({ items: list.items, remaining: remaining(list) }),
    addTodo: ([title]) => apply({ type: 'add', title }),
    setDone: ([id, done]) => apply({ type: 'check', id, done }),
    removeTodo: ([id]) => apply({ type: 'delete', id })
  }
}

const sources = createTodos()

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native)
