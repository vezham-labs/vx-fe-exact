export type Reminder = {
  id: string
  title: string
  note: string
  day: string
  time: string
  daily: boolean
  done: boolean
  version: number
  next: string
}

export type List = { items: Reminder[]; nextId: number }
export type Role = 'owner' | 'editor' | 'viewer' | 'removed'
export type Edit = {
  id: string
  version: number
  title: string
  note: string
  day: string
  time: string
  daily: boolean
}
export type Change =
  | { type: 'add'; title: string }
  | { type: 'edit'; edit: Edit }
  | { type: 'done'; id: string; done: boolean; version: number }
  | { type: 'remove'; id: string; version: number }
export type Result = { list: List; message: string; ok: boolean }
export const emptyList = (): List => ({ items: [], nextId: 1 })

// vx-bot/NOTE: The host supplies minutes east of UTC, including a new offset on a time-zone change.
export const localClock = (epochMs: number, offsetMinutes: number) => {
  const stamp = new Date(epochMs + offsetMinutes * 60000).toISOString()
  return { day: stamp.slice(0, 10), time: stamp.slice(11, 16) }
}
const validDay = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day + 'T00:00:00Z')
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
  )
}
export const nextDay = (day: string) => {
  if (!validDay(day) || day === '9999-12-31')
    throw new Error('Unsupported calendar date')
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}
export const overdue = (item: Reminder, now: { day: string; time: string }) =>
  !item.done &&
  !!item.day &&
  (item.day < now.day ||
    (item.day === now.day && !!item.time && item.time < now.time))
export const changesAllowed = (role: Role) =>
  role === 'owner' || role === 'editor'
export const changeList = (list: List, role: Role, action: Change): Result => {
  const fail = (message: string) => ({ list, ok: false, message })
  if (!changesAllowed(role)) return fail('This list is read-only.')
  const success = (
    items: Reminder[],
    message: string,
    nextId = list.nextId
  ): Result => ({ list: { items, nextId }, ok: true, message })
  if (action.type === 'add') {
    const title = action.title.trim()
    if (!title || [...title].length > 200)
      return fail('Use a title between 1 and 200 characters.')
    const item = {
      id: String(list.nextId),
      title,
      note: '',
      day: '',
      time: '',
      daily: false,
      done: false,
      version: 1,
      next: ''
    }
    return success([...list.items, item], 'Reminder added.', list.nextId + 1)
  }
  const draft = action.type === 'edit' ? action.edit : action
  const current = list.items.find(row => row.id === draft.id)
  if (!current) return fail('This reminder is no longer available.')
  if (current.version !== draft.version) {
    if (action.type === 'done' && current.done === action.done)
      return success(list.items, 'Already updated.')
    return fail('This reminder changed. Reopen it to review your edits.')
  }
  if (action.type === 'remove')
    return success(
      list.items.filter(row => row !== current),
      'Reminder deleted.'
    )
  const item = { ...current, version: current.version + 1 }
  let nextId = list.nextId
  const more: Reminder[] = []
  if (action.type === 'edit') {
    const edit = action.edit
    const title = edit.title.trim()
    if (!title || [...title].length > 200)
      return fail('Use a title between 1 and 200 characters.')
    if ([...edit.note].length > 4000)
      return fail('Shorten the note to 4,000 characters.')
    if (edit.day && !validDay(edit.day)) return fail('Choose a valid date.')
    if (!edit.day && (edit.daily || edit.time))
      return fail('Choose a date before setting a time or repeating.')
    if (edit.time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(edit.time))
      return fail('Choose a valid time.')
    if (edit.daily && edit.day === '9999-12-31')
      return fail('Choose an earlier date.')
    Object.assign(item, {
      title,
      note: edit.note,
      day: edit.day,
      time: edit.time,
      daily: edit.daily
    })
  } else {
    if (item.done === action.done)
      return success(list.items, 'Already updated.')
    item.done = action.done
    if (item.done && item.daily && !item.next) {
      if (item.day === '9999-12-31')
        return fail('Turn off daily repeat before completing the last date.')
      item.next = String(nextId++)
      more.push({
        ...item,
        id: item.next,
        day: nextDay(item.day),
        done: false,
        next: '',
        version: 1
      })
    }
  }
  const items = list.items.map(row => (row === current ? item : row))
  return success(
    [...items, ...more],
    more.length ? 'Next reminder scheduled.' : 'Changes saved.',
    nextId
  )
}
export const summarize = (
  list: List,
  role: Role,
  now: { day: string; time: string }
) => {
  const items =
    role === 'removed'
      ? []
      : list.items.map(item => ({ ...item, late: overdue(item, now) }))
  return {
    items,
    nextId: list.nextId,
    editable: changesAllowed(role),
    remaining: items.filter(row => !row.done).length,
    late: items.filter(row => row.late).length
  }
}
