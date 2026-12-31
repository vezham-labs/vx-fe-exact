import { describe, expect, it } from 'vitest'

import {
  type Edit,
  type NoteHost,
  decodeNotebook,
  notePath,
  openNote,
  resolveNote,
  saveNote,
  syncNote
} from '../src/connected'

const fixture = () => {
  const scope = { account: 'alice', workspace: 'north', contact: 1 }
  let raw = ''
  let seq = 0
  const reply = (fields: object = {}, status = 200) => ({
    status,
    text: JSON.stringify({
      ...scope,
      role: 'editor',
      note: '',
      version: 0,
      ...fields
    })
  })
  const host: NoteHost = {
    scope,
    active: () => true,
    uuid: async () =>
      '00000000-0000-4000-8000-' + String(++seq).padStart(12, '0'),
    read: async () => raw,
    replace: async (before, after) => {
      if (raw !== before) return false
      raw = after
      return true
    },
    request: async () => reply()
  }
  const queued = async () =>
    saveNote(host, await openNote(host), '  Send quote ')
  const remote = async () => {
    const next = await queued()
    host.request = async () => reply({ version: 1, note: 'Shared' }, 409)
    return syncNote(host, next)
  }
  return { scope, reply, host, queued, remote }
}
describe('CRM note synchronization', () => {
  it('limits workspace paths and rejects a snapshot bound to another identity or record', async () => {
    const { queued, scope } = fixture()
    const { raw } = await queued()
    expect(notePath(scope)).toBe('/api/v1/workspaces/north/crm/contacts/1')
    for (const change of [
      { account: 'bob' },
      { workspace: 'south' },
      { contact: 2 }
    ])
      expect(() => decodeNotebook({ ...scope, ...change }, raw)).toThrow(
        'snapshot'
      )
    for (const change of [
      { workspace: 'x/../n' },
      { contact: 0 },
      { contact: 10001 },
      { contact: 1.5 }
    ])
      expect(() => notePath({ ...scope, ...change })).toThrow('scope')
  })
  it('uses the server whitespace rules and UTF-16 limit before writing a queue', async () => {
    const { host } = fixture()
    const start = await openNote(host)
    for (const text of [
      '\u0085 \n\u0085',
      '\ud800',
      'a\udc00',
      '😀'.repeat(121)
    ]) {
      await expect(saveNote(host, start, text)).rejects.toThrow('draft')
      expect(await host.read()).toBe(start.raw)
    }
    const note = '😀'.repeat(120)
    const edit = await saveNote(host, start, ' \u0085\uFEFF' + note + '\u0085 ')
    expect(edit.state.pending?.note).toBe(note)
  })
  it('retries an older queued edit with its original UUID after server trimming', async () => {
    const { host, queued, reply } = fixture()
    const saved = await queued()
    const legacy = JSON.parse(saved.raw)
    legacy.pending.note = '\u0085Send quote\u0085'
    const raw = JSON.stringify(legacy)
    expect(await host.replace(saved.raw, raw)).toBe(true)
    const writes: string[] = []
    const note = { version: 1, note: 'Send quote' }
    host.request = async body => {
      if (!body) return reply(note)
      writes.push(body)
      return reply({ ...note, operation: legacy.pending.operation })
    }
    const reopened = await openNote(host)
    const result = await syncNote(host, reopened)
    expect(writes).toEqual([JSON.stringify(legacy.pending)])
    expect(result.state.pending).toBeNull()
    expect(result.state.accepted).toEqual(note)
  })
  it('keeps the original operation through a lost reply and reopening', async () => {
    const { queued, host, reply } = fixture()
    const edit = await queued()
    const writes: string[] = []
    host.request = async body => {
      if (!body) return reply({ note: 'Send quote', version: 1 })
      writes.push(body)
      if (writes.length === 1) return reply({}, 503)
      const { note, operation } = JSON.parse(body) as Edit
      return reply({ note, operation, version: 1 })
    }
    await expect(syncNote(host, edit)).rejects.toThrow('unavailable')
    const second = await openNote(host)
    expect(second.state.pending).toEqual(edit.state.pending)
    const clean = await syncNote(host, second)
    expect(clean.state.pending).toBeNull()
    expect(clean.state.accepted).toEqual({ note: 'Send quote', version: 1 })
    expect(writes[1]).toBe(writes[0])
  })
  it('reads the current version after a receipt for an older successful edit', async () => {
    const { host, queued, reply } = fixture()
    const edit = await queued()
    const accepted = { ...edit.state.pending, version: 1 }
    const latest = { note: 'Meeting confirmed', version: 2 }
    const requests: string[] = []
    host.request = async body => {
      requests.push(body)
      return reply(body ? accepted : latest)
    }
    const current = await syncNote(host, edit)
    expect(requests).toEqual([JSON.stringify(edit.state.pending), ''])
    expect(current.state.pending).toBeNull()
    expect(current.state.accepted).toEqual(latest)
    expect((await openNote(host)).state.accepted).toEqual(latest)
  })
  it('retains the operation if readback is unavailable, inconsistent or no longer authorized', async () => {
    const { host, queued, reply } = fixture()
    const edit = await queued()
    const accepted = { ...edit.state.pending, version: 1 }
    for (const response of [
      reply({}, 503),
      reply({}, 403),
      reply(),
      reply({ note: 'Different', version: 1 }),
      reply({ note: 'Shared', version: 2, role: 'reader' }),
      reply({ note: 'Other', version: 2, account: 'bob' })
    ]) {
      host.request = async body => (body ? reply(accepted) : response)
      await expect(syncNote(host, edit)).rejects.toThrow()
      expect(await host.read()).toBe(edit.raw)
    }
  })
  it('rechecks the reviewed revision with a new operation for Keep mine', async () => {
    const { remote, host, reply } = fixture()
    const conflict = await remote()
    await expect(syncNote(host, conflict)).rejects.toThrow('review')
    const mine = await resolveNote(host, conflict, true)
    expect(mine.state.pending?.operation).not.toBe(
      conflict.state.pending?.operation
    )
    expect(mine.state.pending?.base).toBe(1)
    host.request = async () => reply({ version: 2, note: 'Edited again' }, 409)
    const again = await syncNote(host, mine)
    expect(again.state.remote?.note).toBe('Edited again')
    expect(again.state.pending?.note).toBe('Send quote')
    const shared = await resolveNote(host, again, false)
    expect(shared.state.accepted.version).toBe(2)
    expect(shared.state.pending).toBeNull()
  })
  it('hides queued edits from readers and does not erase them', async () => {
    const { queued, host, reply } = fixture()
    const { raw } = await queued()
    host.request = async () => reply({ role: 'reader' })
    const reader = await openNote(host)
    expect(reader.state.pending).toBeNull()
    await expect(saveNote(host, reader, 'Other')).rejects.toThrow('access')
    expect(await host.read()).toBe(raw)
  })
  it('refuses competing tab edits, corrupt storage and mismatched receipts', async () => {
    const { host, reply } = fixture()
    const first = await openNote(host)
    const edit = await saveNote(host, first, 'Keep this')
    await expect(saveNote(host, first, 'Changed')).rejects.toThrow('stale')
    for (const change of [
      { note: 'Another' },
      { account: 'bob' },
      { operation: 'wrong' },
      { version: 2 },
      { role: 'reader' }
    ]) {
      host.request = async () =>
        reply({
          operation: edit.state.pending?.operation,
          note: 'Keep this',
          version: 1,
          ...change
        })
      await expect(syncNote(host, edit)).rejects.toThrow()
      expect(await host.read()).toBe(edit.raw)
    }
    host.request = async () => reply()
    host.read = async () => '{'
    await expect(openNote(host)).rejects.toThrow()
  })
  it('leaves the queue intact across access loss, malformed scope and late replies', async () => {
    const { host, queued, reply } = fixture()
    const edit = await queued()
    for (const status of [401, 403, 422, 503]) {
      host.request = async () => reply({}, status)
      await expect(syncNote(host, edit)).rejects.toThrow()
      expect(await host.read()).toBe(edit.raw)
    }
    host.request = async () => {
      host.active = () => false
      return reply({
        operation: edit.state.pending?.operation,
        note: 'Send quote',
        version: 1
      })
    }
    await expect(syncNote(host, edit)).rejects.toThrow('access')
    expect(await host.read()).toBe(edit.raw)
  })
})
