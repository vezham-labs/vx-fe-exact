import { readBook, writeBook } from 'local/notebook'

import { type Change, board, change, emptyBook, restoreBook } from '@vx/notes'

const decode = (body: string) =>
  body ? restoreBook(JSON.parse(body)) : emptyBook()

export const readNotes = async (query: string, group: string) => {
  try {
    return board(decode(await readBook()), query, group)
  } catch {
    return {
      available: false,
      items: [],
      folders: [],
      count: 'Cannot open local notes. Check storage and the app version.'
    }
  }
}
const update = async (command: Change) => {
  try {
    const previous = await readBook()
    const result = change(decode(previous), command)
    if (
      result.saved &&
      !(await writeBook({ previous, next: JSON.stringify(result.book) }))
    )
      return {
        saved: false,
        message: 'Notebook changed. Save a copy to keep your edits.'
      }
    return { saved: result.saved, message: result.message }
  } catch {
    return {
      saved: false,
      message: 'Could not save. Check the latest notes and try again.'
    }
  }
}
export const saveNote = async (
  id: number,
  version: number,
  title: string,
  body: string,
  folder: string
) => await update({ kind: 'save', draft: { id, version, title, body, folder } })
export const changeNote = async (id: number, version: number, kind: string) => {
  if (kind !== 'pin' && kind !== 'trash' && kind !== 'restore')
    throw new Error('Invalid change')
  return await update({ kind, id, version })
}
