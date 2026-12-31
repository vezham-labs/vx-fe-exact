import { type Session, openNote } from '@vx/crm/connected'

import { browserSession } from './session'

export type Account = Awaited<ReturnType<typeof browserSession>>
type Access = { account?: Account; session?: Session; message: string }

// vx-bot/NOTE: The listener owns one contact and one login generation.
// Their deadline covers both the initial read and later offline edits.
export const watchContact = (
  item: { space: string; id: number },
  publish: (access: Access) => void
) => {
  const controller = new AbortController()
  const { signal } = controller
  let deadline: number | undefined
  let poll: number | undefined
  const stop = () => {
    controller.abort()
    window.clearTimeout(deadline)
    window.clearInterval(poll)
  }
  const close = (message: string) => {
    if (signal.aborted) return
    stop()
    publish({ message })
  }
  const unavailable = () =>
    close('Session unavailable. Check your access and try again.')
  const changed = () =>
    close('Your session changed in another tab. Refresh to continue.')
  const open = async () => {
    const account = await browserSession(signal, item.space, item.id, changed)
    if (signal.aborted) return
    if (!account.signed) {
      publish({ account, message: 'Sign in to see shared notes.' })
      return
    }
    if (!account.host.active()) return unavailable()
    deadline = window.setTimeout(
      unavailable,
      Math.max(0, account.expires - Date.now())
    )
    const session = await openNote(account.host)
    if (!account.host.active()) return unavailable()
    publish({
      account,
      session,
      message: session.state.pending
        ? 'Recovered a queued change.'
        : 'Up to date'
    })
    const verify = () => {
      if (signal.aborted) return
      // vx-bot/NOTE: A network outage leaves the original offline deadline in force.
      account.verify(session.role).catch((error: unknown) => {
        if (
          account.host.active() &&
          (error instanceof TypeError ||
            (error instanceof DOMException && error.name === 'TimeoutError'))
        )
          return
        unavailable()
      })
    }
    poll = window.setInterval(verify, 30000)
    window.addEventListener('online', verify, { signal })
    window.addEventListener('focus', verify, { signal })
  }
  window.addEventListener('pagehide', unavailable, { signal })
  void open().catch(unavailable)
  return stop
}
