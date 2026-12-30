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

// vx-bot/NOTE: Both Exact hosts use the supplied epoch and offset. Keep the rules independent of ambient Date access.
const monthLength = (year: number, month: number) => {
  if (month === 2)
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}
const digits = (n: number) => String(n).padStart(2, '0')
const iso = (year: number, month: number, day: number) =>
  String(year).padStart(4, '0') + '-' + digits(month) + '-' + digits(day)
const startOfYear = (year: number) => {
  const y = year - 1
  return 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400)
}
export const localClock = (epochMs: number, offsetMinutes: number) => {
  const minutes = Math.floor(epochMs / 60000) + offsetMinutes
  const days = Math.floor(minutes / 1440)
  const local = minutes - days * 1440
  const ordinal = startOfYear(1970) + days
  // vx-bot/NOTE: A Gregorian cycle has 146097 days. Correct the estimate for the leap years in this cycle.
  let year = 1 + Math.floor((ordinal * 400) / 146097)
  if (ordinal < startOfYear(year)) year--
  if (ordinal >= startOfYear(year + 1)) year++
  let day = ordinal - startOfYear(year) + 1
  let month = 1
  while (month < 12 && day > monthLength(year, month)) {
    day -= monthLength(year, month)
    month++
  }
  return {
    day: iso(year, month, day),
    time: digits(Math.floor(local / 60)) + ':' + digits(local % 60)
  }
}
const validDay = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const [year, month, date] = day.split('-').map(Number)
  return (
    month >= 1 && month <= 12 && date >= 1 && date <= monthLength(year, month)
  )
}
export const nextDay = (day: string) => {
  if (!validDay(day) || day === '9999-12-31')
    throw new Error('Unsupported calendar date')
  const [year, month, date] = day.split('-').map(Number)
  if (date < monthLength(year, month)) return iso(year, month, date + 1)
  return month === 12 ? iso(year + 1, 1, 1) : iso(year, month + 1, 1)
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
export const summarize = (list: List, role: Role) => {
  const items = role === 'removed' ? [] : list.items
  return {
    items,
    nextId: list.nextId,
    editable: changesAllowed(role),
    remaining: items.filter(row => !row.done).length
  }
}
