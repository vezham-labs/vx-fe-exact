import { identifier, profile, read, replace, request } from 'local/crm-store'

import {
  type NoteHost,
  type Session,
  openNote,
  resolveNote,
  saveNote,
  syncNote
} from '@vx/crm/connected'

type Lease = {
  account: string
  workspace: string
  contact: number
  epoch: string
  ttl: number
}
const host = (p: Lease): NoteHost => {
  const { account, workspace, contact, epoch } = p
  return {
    scope: { account, workspace, contact },
    active: () => p.ttl > 0,
    read: () => read({ epoch }),
    replace: (before, after) => replace({ epoch, before, after }),
    uuid: () => identifier({ epoch }),
    request: async body => JSON.parse(await request({ epoch, body }))
  }
}
const view = (p: Lease, s: Session) => ({
  epoch: p.epoch,
  ttl: p.ttl,
  scope: p.workspace + ' · ' + p.account + ' · #' + p.contact,
  role: s.role,
  raw: JSON.stringify(s),
  note: s.state.accepted.note,
  version: s.state.accepted.version,
  queued: s.state.pending?.note ?? '',
  remote: s.state.remote?.note ?? ''
})
export const load = async (snapshot: string) => {
  const p: Lease = JSON.parse(await profile())
  if (snapshot) {
    const cached = JSON.parse(snapshot)
    if (cached.epoch !== p.epoch) throw Error('session')
    return view(p, JSON.parse(cached.raw))
  }
  return view(p, await openNote(host(p)))
}
export const act = async (
  epoch: string,
  raw: string,
  action: string,
  input: string
) => {
  const p: Lease = JSON.parse(await profile())
  if (epoch !== p.epoch) throw Error('session')
  const api = host(p)
  const s: Session = JSON.parse(raw)
  const next =
    action === 'save'
      ? await saveNote(api, s, input)
      : action === 'sync'
        ? await syncNote(api, s)
        : await resolveNote(api, s, action === 'mine')
  return JSON.stringify({ epoch, raw: JSON.stringify(next) })
}
