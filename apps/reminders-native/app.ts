import {
  type Change,
  type List,
  changeList,
  emptyList,
  localClock,
  overdue,
  summarize
} from '@vx/reminders'

import type { Answer, Sources } from './app.contract.d.ts'

export const grants = ''

export const createReminders = (): Sources => {
  let current: List | undefined
  const apply = (snapshot: List, action: Change) => {
    const result = changeList(
      current ?? { items: snapshot.items, nextId: snapshot.nextId },
      'owner',
      action
    )
    current = result.list
    return { saved: result.ok, message: result.message }
  }
  return {
    reminders: () => summarize(current ?? emptyList(), 'owner'),
    dueReminders: ([list, elapsed, offset, epoch]) => {
      const now = localClock(epoch + elapsed, offset)
      return {
        ids: list.items.filter(item => overdue(item, now)).map(item => item.id)
      }
    },
    addReminder: ([list, title]) => apply(list, { type: 'add', title }),
    completeReminder: ([list, id, version, done]) =>
      apply(list, { type: 'done', id, version, done }),
    editReminder: ([list, id, version, title, note, day, time, daily]) =>
      apply(list, {
        type: 'edit',
        edit: { id, version, title, note, day, time, daily }
      }),
    removeReminder: ([list, id, version]) =>
      apply(list, { type: 'remove', id, version })
  }
}
const sources = createReminders()
export const answer: Answer = (name, args, store, storage, native) =>
  sources[name](args, store, storage, native)
