import { type Todo, type TodoAction, remaining, updateList } from '@vx/todos'

// vx-bot/NOTE: Keep the snapshot explicit. Exact 3 can evaluate two source calls in different runtimes.
const changeList = (items: Todo[], nextId: number, action: TodoAction) => {
  const next = updateList({ items, nextId }, action)
  return { items: next.items, nextId: next.nextId, remaining: remaining(next) }
}

export const addTodo = (items: Todo[], nextId: number, title: string) => {
  return changeList(items, nextId, { type: 'add', title })
}

export const renameTodo = (
  items: Todo[],
  nextId: number,
  id: string,
  title: string
) => {
  return changeList(items, nextId, { type: 'rename', id, title })
}

export const setDone = (
  items: Todo[],
  nextId: number,
  id: string,
  done: boolean
) => {
  return changeList(items, nextId, { type: 'check', id, done })
}

export const removeTodo = (items: Todo[], nextId: number, id: string) => {
  return changeList(items, nextId, { type: 'delete', id })
}
