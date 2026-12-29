import { Button } from '@vezham/react-v3'

import type { visibleTodos } from '@vx/todos/connected'

export const ReaderTasks = ({
  list: { items, remaining },
  refresh
}: {
  list: ReturnType<typeof visibleTodos>
  refresh?: () => void
}) => (
  <section className="todos connected" aria-labelledby="list-name">
    <header className="todos__header">
      <h1 className="todos__heading" id="list-name">
        My tasks
      </h1>
      <output className="todos__count">
        {remaining} {remaining === 1 ? 'item' : 'items'} left
      </output>
    </header>
    <div className="connected__sync">
      <span role="status">Read only</span>
      <Button variant="ghost" onPress={refresh}>
        Refresh
      </Button>
    </div>
    {items.length ? (
      <ul aria-label="Tasks">
        {items.map(item => (
          <li key={item.resource_id} className="todos__row">
            <span className="todos__title">{item.title}</span>
            <span>{item.done ? 'Completed' : 'Open'}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="todos__empty">Your list is clear.</p>
    )}
  </section>
)
