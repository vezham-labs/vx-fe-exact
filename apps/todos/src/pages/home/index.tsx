import { useHydrated } from '@tanstack/react-router'
import { useReducer, useState } from 'react'

import { Button, Checkbox, Input } from '@vezham/react-v3'

import { createList, remaining, updateList } from '@vx/todos'

const TodosPage = () => {
  const ready = useHydrated()
  const [list, dispatch] = useReducer(updateList, undefined, createList)
  const [draft, setDraft] = useState('')
  const left = remaining(list)

  return (
    <section className="todos" aria-labelledby="todos-heading">
      <header className="todos__header">
        <h1 id="todos-heading" className="todos__heading">
          Todos
        </h1>
        <output className="todos__count">
          {left} {left === 1 ? 'item' : 'items'} left
        </output>
      </header>
      <form
        className="todos__form"
        onSubmit={event => {
          event.preventDefault()
          if (!draft.trim()) return
          dispatch({ type: 'add', title: draft })
          setDraft('')
        }}>
        <Input
          aria-label="New todo"
          className="todos__input"
          placeholder="What needs doing?"
          disabled={!ready}
          value={draft}
          onChange={event => setDraft(event.target.value)}
        />
        <Button type="submit" isDisabled={!draft.trim()}>
          Add
        </Button>
      </form>
      {list.items.length === 0 && (
        <p className="todos__empty">
          Your list is clear. Add a task to get started.
        </p>
      )}
      <ul aria-label="Tasks">
        {list.items.map(todo => (
          <li key={todo.id} className="todos__row">
            <Checkbox
              className="todos__checkbox"
              isSelected={todo.done}
              onChange={done => dispatch({ type: 'check', id: todo.id, done })}>
              <Checkbox.Content>
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                <span className="todos__title">{todo.title}</span>
              </Checkbox.Content>
            </Checkbox>
            <Button
              variant="ghost"
              className="todos__delete"
              aria-label={`Delete ${todo.title}`}
              onPress={() => dispatch({ type: 'delete', id: todo.id })}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default TodosPage
