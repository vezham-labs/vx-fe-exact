import { createFileRoute } from '@tanstack/react-router'

import ConnectedTodos from '@pages/connected'

export const Route = createFileRoute('/connected')({
  component: ConnectedTodos
})
