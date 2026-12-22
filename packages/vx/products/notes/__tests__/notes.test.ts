import { describe, expect, it } from 'vitest'

import {
  board,
  change,
  emptyBook,
  folders,
  matches,
  newNote,
  restoreBook
} from '../src/index'

const write = (title = '  Pier  ', body = 'Jetty', folder = '  Trips ') =>
  ({ kind: 'save', draft: { ...newNote(), title, body, folder } }) as const

describe('private notebook', () => {
  it('normalizes names, preserves text and guards stale edits', () => {
    const original = change(emptyBook(), write()).book
    const [note] = original.items
    expect(note).toMatchObject({
      id: 1,
      version: 1,
      title: 'Pier',
      body: 'Jetty',
      folder: 'Trips'
    })
    const edit = {
      kind: 'save',
      draft: { ...note, body: '\n**Bold**  ' }
    } as const
    const { book } = change(original, edit)
    expect(change(book, edit)).toMatchObject({ book, saved: false })
    expect(book.items[0].body).toBe('\n**Bold**  ')
    expect(original.items[0].body).toBe('Jetty')
    expect(restoreBook(structuredClone(book))).toEqual(book)
    expect(() => restoreBook({ ...book, items: [note, note] })).toThrow()
    expect(() => restoreBook({ items: [], revision: -1 })).toThrow()
  })
  it('preserves newer notebooks and blocks revision overflow', () => {
    const book = change(emptyBook(), write()).book
    expect(() => restoreBook({ ...book, schemaVersion: 2 })).toThrow()
    const full = restoreBook({ ...book, revision: Number.MAX_SAFE_INTEGER })
    expect(change(full, write('Limit'))).toMatchObject({
      saved: false,
      book: full
    })
  })
  it('supports folder filtering, search, pinning and reversible deletion', () => {
    const first = change(emptyBook(), write()).book
    const second = change(first, write('Gifts', 'For Kay', 'trips')).book
    expect(folders(second)).toEqual(['Trips'])
    expect(matches(second, ' jETTY ', 'folder/Trips')).toEqual(first.items)
    const pinned = change(second, { kind: 'pin', id: 1, version: 1 }).book
    expect(matches(pinned, '')[0].id).toBe(1)
    expect(board(pinned, '', 'pinned').count).toBe('1 note')
    const trash = change(pinned, { kind: 'trash', id: 1, version: 3 }).book
    expect(matches(trash, '', 'pinned')).toHaveLength(0)
    expect(matches(trash, 'jetty', 'trash')).toHaveLength(1)
    expect(change(trash, { kind: 'pin', id: 1, version: 4 }).saved).toBe(false)
    expect(
      change(trash, { kind: 'restore', id: 1, version: 4 }).book.items[0]
        .trashed
    ).toBe(false)
  })
  it('rejects empty and oversize fields before writing', () => {
    for (const action of [
      write('  '),
      write('x'.repeat(161)),
      write('x', 'x'.repeat(32001)),
      write('x', '', 'x'.repeat(61))
    ])
      expect(change(emptyBook(), action)).toMatchObject({
        book: emptyBook(),
        saved: false
      })
  })
})
