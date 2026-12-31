// vx-bot/NOTE: The credential and the local persistence mechanism live in the host.
// A pending decision stays bound to its original operation and reviewed revision.
import type { operations, paths } from './generated/contacts.generated'

type ContactNote =
  operations['readContactNote']['responses'][200]['content']['application/json']
export type NoteScope = Pick<ContactNote, 'account' | 'workspace' | 'contact'>
export type NoteRole = ContactNote['role']
export type Note = Pick<ContactNote, 'version' | 'note'>
export type Edit =
  operations['writeContactNote']['requestBody']['content']['application/json']
export type Reply = { status: number; text: string }
export type Notebook = {
  schema: 1
  scope: NoteScope
  accepted: Note
  pending: Edit | null
  remote: Note | null
}
export type NoteHost = {
  scope: NoteScope
  active: () => boolean
  read: () => Promise<string>
  replace: (before: string, after: string) => Promise<boolean>
  uuid: () => Promise<string>
  request: (body: string) => Promise<Reply>
}
export type Session = { state: Notebook; role: NoteRole; raw: string }
const owner = /^[a-z][a-z0-9-]{0,62}$/
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
// vx-bot/NOTE: Go trims Unicode White_Space, which includes U+0085.
// Older queues keep their original operation and body when retried.
const serverText = (text: string) =>
  text.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
const valid = (input: unknown): input is string =>
  typeof input === 'string' &&
  input.length > 0 &&
  input.length <= 240 &&
  input === input.trim() &&
  !input.includes('\u0000')
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const same = (row: unknown, scope: NoteScope) =>
  object(row) &&
  row.account === scope.account &&
  row.workspace === scope.workspace &&
  row.contact === scope.contact
const revision = (v: unknown): v is Note & Record<string, unknown> =>
  object(v) &&
  typeof v.version === 'number' &&
  Number.isSafeInteger(v.version) &&
  (v.version === 0 ? v.note === '' : v.version > 0 && valid(v.note))
const copy = (row: Note) => ({ note: row.note, version: row.version })
export const scopeKey = (s: NoteScope) => {
  if (
    !owner.test(s.account) ||
    !owner.test(s.workspace) ||
    !Number.isInteger(s.contact) ||
    s.contact < 1 ||
    s.contact > 10000
  )
    throw Error('scope')
  return ['vx.crm.1', s.account, s.workspace, s.contact].join('/')
}
export const notePath = (s: NoteScope) => {
  scopeKey(s)
  const path: keyof paths =
    '/api/v1/workspaces/{workspace}/crm/contacts/{contact}'
  return path
    .replace('{workspace}', s.workspace)
    .replace('{contact}', String(s.contact))
}
const active = (h: NoteHost) => {
  if (!h.active()) throw Error('access')
}
export const decodeNotebook = (s: NoteScope, raw: string): Notebook => {
  const value: unknown = JSON.parse(raw)
  if (
    !object(value) ||
    value.schema !== 1 ||
    !same(value.scope, s) ||
    !revision(value.accepted)
  )
    throw Error('snapshot')
  const { pending, accepted, remote } = value
  if (
    pending !== null &&
    (!object(pending) ||
      typeof pending.operation !== 'string' ||
      !uuid.test(pending.operation) ||
      pending.base !== accepted.version ||
      !valid(pending.note))
  )
    throw Error('operation')
  if (
    remote !== null &&
    (!pending || !revision(remote) || remote.version <= accepted.version)
  )
    throw Error('conflict')
  return value as Notebook
}
const receive = async (h: NoteHost, edit?: Edit) => {
  active(h)
  const res = await h.request(edit ? JSON.stringify(edit) : '')
  active(h)
  if (res.status === 401 || res.status === 403) throw Error('access')
  if (res.status === 422) throw Error('operation')
  if (res.status !== 200 && !(edit && res.status === 409))
    throw Error('unavailable')
  const row: unknown = JSON.parse(res.text)
  if (
    !object(row) ||
    !same(row, h.scope) ||
    !revision(row) ||
    (row.role !== 'editor' && row.role !== 'reader')
  )
    throw Error('response')
  const role: NoteRole = row.role
  if (edit && role !== 'editor') throw Error('access')
  if (edit && res.status === 200) {
    if (
      row.operation !== edit.operation ||
      row.note !== serverText(edit.note) ||
      row.version !== edit.base + 1
    )
      throw Error('receipt')
  } else if (row.operation !== undefined || (edit && row.version <= edit.base))
    throw Error('response')
  return { value: copy(row), role, conflict: res.status === 409 }
}
const persist = async (
  h: NoteHost,
  old: string,
  state: Notebook,
  role: NoteRole
): Promise<Session> => {
  active(h)
  const raw = JSON.stringify(state)
  decodeNotebook(h.scope, raw)
  if (!(await h.replace(old, raw))) throw Error('stale')
  active(h)
  return { raw, state, role }
}
export const openNote = async (h: NoteHost): Promise<Session> => {
  scopeKey(h.scope)
  // vx-bot/NOTE: Membership is required before reading even a cached edit.
  const { value, role } = await receive(h)
  if (role === 'reader')
    return {
      raw: '',
      role,
      state: {
        schema: 1,
        scope: h.scope,
        accepted: value,
        pending: null,
        remote: null
      }
    }
  const raw = await h.read()
  active(h)
  const old = raw ? decodeNotebook(h.scope, raw) : null
  if (old) {
    const latest = old.remote ?? old.accepted
    if (
      value.version < latest.version ||
      (value.version === latest.version && value.note !== latest.note)
    )
      throw Error('stale')
    if (old.pending) {
      if (old.remote && old.remote.version !== value.version)
        return persist(h, raw, { ...old, remote: value }, role)
      return { raw, role, state: old }
    }
  }
  return persist(
    h,
    raw,
    { schema: 1, scope: h.scope, accepted: value, pending: null, remote: null },
    role
  )
}
const writable = (h: NoteHost, s: Session) => {
  active(h)
  if (
    s.role !== 'editor' ||
    !same(s.state.scope, h.scope) ||
    s.raw !== JSON.stringify(s.state)
  )
    throw Error('access')
}
export const saveNote = async (h: NoteHost, s: Session, input: string) => {
  writable(h, s)
  const note = input.replace(/^[\s\u0085]+|[\s\u0085]+$/gu, '')
  if (/[\ud800-\udfff]/u.test(note)) throw Error('draft')
  if (s.state.pending || !valid(note) || note === s.state.accepted.note)
    throw Error('draft')
  const pending = {
    base: s.state.accepted.version,
    operation: await h.uuid(),
    note
  }
  return persist(h, s.raw, { ...s.state, pending }, s.role)
}
export const syncNote = async (h: NoteHost, s: Session) => {
  writable(h, s)
  const edit = s.state.pending
  if (!edit || s.state.remote) throw Error('review')
  if ((await h.read()) !== s.raw) throw Error('stale')
  const { value, conflict } = await receive(h, edit)
  if (conflict) return persist(h, s.raw, { ...s.state, remote: value }, s.role)

  // vx-bot/NOTE: A replay returns the original receipt. A colleague may already
  // have saved a newer note. Keep the operation until we can verify the head.
  const current = await receive(h)
  if (current.role !== 'editor') throw Error('access')
  if (
    current.value.version < value.version ||
    (current.value.version === value.version &&
      current.value.note !== value.note)
  )
    throw Error('stale')
  return persist(
    h,
    s.raw,
    { ...s.state, accepted: current.value, pending: null },
    current.role
  )
}
export const resolveNote = async (h: NoteHost, s: Session, mine: boolean) => {
  writable(h, s)
  const { pending, remote } = s.state
  if (!pending || !remote) throw Error('review')
  // vx-bot/NOTE: A new decision uses a fresh ID. Never silently overwrite a newer revision.
  const next = mine
    ? { base: remote.version, operation: await h.uuid(), note: pending.note }
    : null
  return persist(
    h,
    s.raw,
    { ...s.state, accepted: remote, remote: null, pending: next },
    s.role
  )
}
