import { Button } from '@vezham/react-v3'

import type { TodoSnapshot } from '@vx/todos/connected'

export const ConflictReview = ({
  snapshot,
  onDiscard
}: {
  snapshot: TodoSnapshot
  onDiscard: (id: string, operation: string) => void
}) => (
  <>
    {Object.keys(snapshot.blocked).map(id => {
      const chain = snapshot.queue.filter(op => op.resource_id === id)
      const remote = snapshot.rows[id]?.row
      if (!chain.length) return null
      const local = chain[chain.length - 1]
      return (
        <section
          key={id}
          className="connected__review"
          aria-label="Conflicting edit">
          <h2>Review this task</h2>
          <p>
            Your change — {local.deleted ? 'Delete ' : ''}
            {local.title} ({local.done ? 'completed' : 'active'})
          </p>
          <p>
            Server —{' '}
            {remote && !remote.deleted
              ? remote.title +
                ' (' +
                (remote.done ? 'completed' : 'active') +
                ')'
              : 'No current task'}
          </p>
          <Button
            variant="secondary"
            onPress={() => onDiscard(id, chain[0].operation_id)}>
            Discard local changes
          </Button>
        </section>
      )
    })}
  </>
)
