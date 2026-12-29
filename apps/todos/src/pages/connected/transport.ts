import { referenceService } from '@vx/todos/connected'

export { referenceScope as scope } from '@vx/todos/connected'

export const service = referenceService(async (path, body) => {
  if (!['127.0.0.1', 'localhost'].includes(window.location.hostname))
    throw new Error('This example needs the local Todo server')
  return fetch(path, {
    ...(body
      ? {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' }
        }
      : {}),
    credentials: 'omit',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  })
})
