import { Button } from '@vezham/react-v3'

import { type TodoSnapshot, todoReviews } from '@vx/todos/connected'

export const ConflictReview = ({
  snapshot,
  onDiscard
}: {
  snapshot: TodoSnapshot
  onDiscard: (id: string, operation: string, version: number) => void
}) => (
  <>
    {todoReviews(snapshot, snapshot.scope).map(
      ({ id, operation, version, local, shared }) => (
        <section
          key={id}
          className="connected__review"
          aria-label="Conflicting edit">
          <h2>Review this task</h2>
          <p>Your change — {local}</p>
          <p>Server — {shared}</p>
          <Button
            variant="secondary"
            onPress={() => onDiscard(id, operation, version)}>
            Discard local changes
          </Button>
        </section>
      )
    )}
  </>
)
