export interface Note {
  id: number
  version: number
  title: string
  body: string
  folder: string
  pinned: boolean
  trashed: boolean
}
export type Draft = Pick<Note, 'id' | 'version' | 'title' | 'body' | 'folder'>
export type Notebook = { revision: number; items: Note[] }
export type Change =
  | { kind: 'save'; draft: Draft }
  | { kind: 'trash' | 'pin' | 'restore'; id: number; version: number }
export type Outcome = {
  book: Notebook
  saved: boolean
  message: string
  id: number
}

export const newNote = (folder = ''): Draft => ({
  id: 0,
  version: 0,
  title: '',
  body: '',
  folder
})

// vx-bot/NOTE: Revision numbers order writes without trusting the device clock.
export const emptyBook = (): Notebook => ({ revision: 0, items: [] })
export const label = (count: number) =>
  count === 1 ? '1 note' : count + ' notes'
export const folders = (book: Notebook) =>
  [
    ...new Set(
      book.items.filter(n => !n.trashed && n.folder).map(n => n.folder)
    )
  ].sort()

export const matches = (book: Notebook, query: string, group = 'all') => {
  const needle = query.trim().toLowerCase()
  return book.items
    .filter(note => {
      if (note.trashed !== (group === 'trash')) return false
      if (group === 'pinned' && !note.pinned) return false
      if (group.startsWith('folder/') && note.folder !== group.slice(7))
        return false
      return [note.title, note.body, note.folder].some(text =>
        text.toLowerCase().includes(needle)
      )
    })
    .sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || b.version - a.version
    )
}

const validNumber = (n: unknown) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const validText = (value: unknown, limit: number) =>
  typeof value === 'string' && value.length <= limit && !value.includes('\0')
const validDraft = (draft: Draft) =>
  validText(draft.title, 160) &&
  !!draft.title.trim() &&
  validText(draft.folder, 60) &&
  validText(draft.body, 32000)

export const restoreBook = (value: unknown): Notebook => {
  const book = value as Notebook
  if (
    !book ||
    typeof book !== 'object' ||
    ('schemaVersion' in book && book.schemaVersion !== 1) ||
    !(book.revision === 0 || validNumber(book.revision)) ||
    !Array.isArray(book.items)
  )
    throw new Error('Cannot read this notebook')
  const ids = new Set<number>()
  for (const note of book.items) {
    if (
      !note ||
      !validDraft(note) ||
      !validNumber(note.id) ||
      !validNumber(note.version) ||
      note.id > note.version ||
      note.version > book.revision ||
      ids.has(note.id) ||
      typeof note.pinned !== 'boolean' ||
      typeof note.trashed !== 'boolean'
    )
      throw new Error('Cannot read this note')
    ids.add(note.id)
  }
  return book
}

export const change = (book: Notebook, action: Change): Outcome => {
  const { id, version } = action.kind === 'save' ? action.draft : action
  const fail = (message: string) => ({ book, saved: false, message, id })
  const current = book.items.find(note => note.id === id)
  const creating = action.kind === 'save' && id === 0 && version === 0
  if (!creating && (!current || current.version !== version))
    return fail('Changed elsewhere. Save a copy to keep your edits.')
  if (!!current?.trashed !== (action.kind === 'restore'))
    return fail('This note has moved.')
  if (book.revision === Number.MAX_SAFE_INTEGER)
    return fail('This notebook has reached its revision limit.')
  const next = book.revision + 1
  let updated: Note
  if (action.kind === 'save') {
    const { title, body, folder } = action.draft
    if (!title.trim()) return fail('Enter a title.')
    const trimmed = {
      id,
      version,
      title: title.trim(),
      body,
      folder: folder.trim()
    }
    if (!validDraft(trimmed))
      return fail(
        'Use up to 160 characters for the title, 60 for the folder and 32,000 for the note.'
      )
    const existing = folders(book).find(
      f => f.toLowerCase() === trimmed.folder.toLowerCase()
    )
    updated = {
      ...trimmed,
      folder: existing ?? trimmed.folder,
      id: current?.id ?? next,
      version: next,
      pinned: current?.pinned ?? false,
      trashed: false
    }
  } else {
    if (!current) return fail('Note unavailable.')
    updated = {
      ...current,
      version: next,
      trashed: action.kind === 'trash',
      pinned: action.kind === 'pin' ? !current.pinned : current.pinned
    }
  }
  return {
    book: {
      revision: next,
      items: [updated, ...book.items.filter(n => n.id !== id)]
    },
    saved: true,
    message: 'Saved',
    id: updated.id
  }
}

export const board = (book: Notebook, query: string, group: string) => {
  const items = matches(book, query, group)
  return {
    available: true,
    items,
    folders: folders(book),
    count: label(items.length)
  }
}
