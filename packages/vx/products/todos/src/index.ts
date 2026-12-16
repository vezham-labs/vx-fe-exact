export type Todo = { id: string; title: string; done: boolean }

export type TodoList = { items: Todo[]; nextId: number }

export type TodoAction =
  | { type: 'add'; title: string }
  | { type: 'rename'; id: string; title: string }
  | { type: 'check'; id: string; done: boolean }
  | { type: 'delete'; id: string }

export const createList = (): TodoList => ({ items: [], nextId: 1 })

export const remaining = ({ items }: TodoList) =>
  items.reduce((count, todo) => count + (todo.done ? 0 : 1), 0)

export const updateList = (list: TodoList, action: TodoAction): TodoList => {
  const { items, nextId } = list

  switch (action.type) {
    case 'add': {
      const title = action.title.trim()
      if (!title) return list

      const todo = { id: String(nextId), title, done: false }
      return { items: [...items, todo], nextId: nextId + 1 }
    }
    case 'rename': {
      const title = action.title.trim()
      if (!title) return list
      return {
        ...list,
        items: items.map(todo =>
          todo.id === action.id ? { ...todo, title } : todo
        )
      }
    }
    case 'check':
      return {
        ...list,
        items: items.map(todo =>
          todo.id === action.id ? { ...todo, done: action.done } : todo
        )
      }
    case 'delete':
      return { ...list, items: items.filter(todo => todo.id !== action.id) }
  }
}
