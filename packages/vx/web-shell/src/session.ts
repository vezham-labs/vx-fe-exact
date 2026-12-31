const header = 'Exact-Login'
type Invalid = () => Error
const noStore = (reply: Response) =>
  reply.headers
    .get('Cache-Control')
    ?.split(',')
    .some(value => value.trim().toLowerCase() === 'no-store')

const request = (path: string, signal: AbortSignal, init?: RequestInit) =>
  fetch(new URL(path, window.location.origin), {
    ...init,
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])
  })

// vx-bot/NOTE: This identifier detects a changed cookie. Only the server
// has the Go bearer. Keep the identifier out of storage and UI state.
const readLogin = async (signal: AbortSignal, invalid: Invalid) => {
  const started = Date.now()
  const reply = await request('/auth/session', signal)
  const generation = reply.headers.get(header)
  if (reply.status !== 200 || !noStore(reply) || !generation) throw invalid()
  const data: unknown = await reply.json()
  if (
    !data ||
    typeof data !== 'object' ||
    !('subject' in data) ||
    typeof data.subject !== 'string' ||
    !('state' in data) ||
    !('error' in data) ||
    data.error !== ''
  )
    throw invalid()
  signal.throwIfAborted()
  const signedIn = data.state === 'signed-in'
  if (
    signedIn
      ? !/^[a-z][a-z0-9-]{0,62}$/.test(data.subject) ||
        !/^[A-Za-z0-9_-]{22,128}$/.test(generation)
      : data.state !== 'signed-out' ||
        data.subject !== '' ||
        generation !== 'none'
  )
    throw invalid()
  // vx-bot/NOTE: Count the round trip against the remaining lifetime.
  // A short server session must close the editor even when offline.
  const lifetime = reply.headers.get('Vx-Session-Remaining-Ms') ?? ''
  if (
    signedIn &&
    (!/^[1-9][0-9]{0,5}$/.test(lifetime) || Number(lifetime) > 900000)
  )
    throw invalid()
  return {
    subject: data.subject,
    generation,
    recheck: signedIn && reply.headers.get('Vx-Session-Recheck') === '1',
    expiresAt: started + Number(lifetime)
  }
}

export const accountSession = async (
  signal: AbortSignal,
  workspace: string,
  invalid: Invalid
) => {
  const { subject, generation, expiresAt, recheck } = await readLogin(
    signal,
    invalid
  )
  const active = () =>
    Boolean(subject) && !signal.aborted && Date.now() < expiresAt
  const assertActive = () => {
    if (!active()) throw invalid()
  }
  const send = async (
    path: string,
    body?: string,
    action?: 'exactSignIn' | 'exactSignOut',
    owner = signal
  ) => {
    owner.throwIfAborted()
    if (!action) assertActive()
    else if (
      action === 'exactSignIn'
        ? path !== '/auth/sign-in' || subject
        : path !== '/auth/sign-out' || !subject
    )
      throw invalid()
    const reply = await request(path, owner, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        [header]: generation,
        ...(action ? { 'X-Exact-Account': action } : {}),
        // vx-bot/NOTE: The URL fragment never reaches the server. This names
        // only the return screen. The API checks membership after sign-in.
        ...(action === 'exactSignIn' ? { 'X-Vx-Workspace': workspace } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body
    })
    if (
      owner.aborted ||
      (!action && !active()) ||
      reply.headers.get(header) !== generation ||
      !noStore(reply)
    ) {
      await reply.body?.cancel().catch(() => undefined)
      throw invalid()
    }
    return reply
  }
  const current = async () => {
    const next = await readLogin(signal, invalid)
    if (next.generation !== generation || next.subject !== subject)
      throw invalid()
  }
  const role = (reply: Response, expected?: string) => {
    assertActive()
    const value = reply.headers.get('Vx-Workspace-Role')
    if (
      (value !== 'reader' && value !== 'editor') ||
      (expected !== undefined && expected !== value)
    ) {
      void reply.body?.cancel().catch(() => undefined)
      throw invalid()
    }
    return value
  }
  const change = async (owner: AbortSignal) => {
    const response = await send(
      subject ? '/auth/sign-out' : '/auth/sign-in',
      '{}',
      subject ? 'exactSignOut' : 'exactSignIn',
      owner
    )
    if (response.status !== 200) throw invalid()
    const result = await response.json()
    owner.throwIfAborted()
    if (result?.ok !== true) throw invalid()
    if (result.location !== undefined) {
      if (
        subject ||
        typeof result.location !== 'string' ||
        !result.location.startsWith('/auth/')
      )
        throw invalid()
      const url = new URL(result.location, window.location.origin)
      if (
        url.origin !== window.location.origin ||
        !url.pathname.startsWith('/auth/')
      )
        throw invalid()
      return url
    }
    const next = await readLogin(owner, invalid)
    if (Boolean(next.subject) === Boolean(subject)) throw invalid()
    return undefined
  }
  return {
    subject,
    active,
    assertActive,
    current,
    change,
    expiresAt,
    recheck,
    role,
    request: (path: string, body?: string) => send(path, body)
  }
}
