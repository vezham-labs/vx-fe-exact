import {
  type Change,
  type Reminder,
  changeList,
  localClock,
  overdue,
  summarize
} from '@vx/reminders'

// vx-bot/NOTE: Carry each revision through the Contract so a new worker never depends on a previous call's memory.
const update = (items: Reminder[], nextId: number, action: Change) => {
  const result = changeList({ items, nextId }, 'owner', action)
  const view = summarize(result.list, 'owner')
  return {
    items: view.items,
    nextId: view.nextId,
    remaining: view.remaining,
    saved: result.ok,
    message: result.message
  }
}
export const visibleReminders = (
  items: Reminder[],
  query: string,
  hideDone: boolean,
  start: number,
  offset: number,
  epoch: number
) => {
  const now = localClock(epoch, offset)
  const find = query.toLowerCase()
  const filtered = items.filter(
    item =>
      (!hideDone || !item.done) &&
      (item.title.toLowerCase().includes(find) ||
        item.note.toLowerCase().includes(find))
  )
  const limit = 50
  const last = Math.max(0, Math.floor((filtered.length - 1) / limit) * limit)
  const first = Math.min(start, last)
  const rows = filtered
    .slice(first, first + limit)
    .map(item => ({ ...item, due: overdue(item, now) }))
  return {
    rows,
    first,
    more: first < last,
    late: items.filter(item => overdue(item, now)).length
  }
}
export const addReminder = (items: Reminder[], nextId: number, title: string) =>
  update(items, nextId, { type: 'add', title })
export const completeReminder = (
  items: Reminder[],
  nextId: number,
  id: string,
  version: number,
  done: boolean
) => update(items, nextId, { type: 'done', id, version, done })
export const removeReminder = (
  items: Reminder[],
  nextId: number,
  id: string,
  version: number
) => update(items, nextId, { type: 'remove', id, version })
export const editReminder = (
  items: Reminder[],
  nextId: number,
  id: string,
  version: number,
  title: string,
  note: string,
  day: string,
  time: string,
  daily: boolean
) =>
  update(items, nextId, {
    type: 'edit',
    edit: { id, version, title, note, day, time, daily }
  })
