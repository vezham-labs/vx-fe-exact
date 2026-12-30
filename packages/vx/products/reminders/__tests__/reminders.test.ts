import { describe, expect, it } from 'vitest'

import {
  type Change,
  type List,
  type Reminder,
  changeList,
  emptyList,
  localClock,
  nextDay,
  overdue,
  summarize
} from '../src'

const create = (title = '  Book train  ') =>
  changeList(emptyList(), 'owner', { type: 'add', title }).list
const update = (before: List, patch: Partial<Reminder>) =>
  changeList(before, 'editor', {
    type: 'edit',
    edit: { ...before.items[0], ...patch }
  })
const finish = (list: List, done = true) =>
  changeList(list, 'editor', {
    type: 'done',
    id: list.items[0].id,
    version: list.items[0].version,
    done
  }).list
describe('Reminder calendar and roles', () => {
  it('trims, rejects blank or excessive input and counts Unicode characters', () => {
    expect(create().items[0].title).toBe('Book train')
    expect(create('  ').items).toHaveLength(0)
    expect(create('🌿'.repeat(200)).items).toHaveLength(1)
    expect(create('a'.repeat(201)).items).toHaveLength(0)
  })
  it('validates the local calendar, clock and repeat dependency', () => {
    const list = create()
    for (const patch of [
      { day: '2026-02-29' },
      { day: '2025-13-01' },
      { time: '12:30' },
      { daily: true },
      { day: '2026-02-28', time: '24:00' },
      { day: '2026-02-28', time: '05:60' },
      { note: 'x'.repeat(4001) }
    ]) {
      const changed = update(list, patch)
      expect(changed.ok).toBe(false)
      expect(changed.list).toBe(list)
    }
  })
  it('compares local calendar dates and times, with no overdue undated tasks', () => {
    const now = { day: '2026-12-16', time: '12:00' }
    const r = create().items[0]
    expect(overdue(r, now)).toBe(false)
    expect(overdue({ ...r, day: now.day }, now)).toBe(false)
    expect(overdue({ ...r, ...now }, now)).toBe(false)
    expect(overdue({ ...r, day: now.day, time: '11:59' }, now)).toBe(true)
    expect(overdue({ ...r, day: '2026-12-15' }, now)).toBe(true)
    expect(overdue({ ...r, day: '2026-12-15', done: true }, now)).toBe(false)
    expect(localClock(Date.UTC(2026, 0, 5, 2, 37), 330)).toEqual({
      day: '2026-01-05',
      time: '08:07'
    })
  })
  it('matches UTC at Gregorian boundaries, before the epoch and across quarter-hour offsets', () => {
    for (const year of [
      1, 99, 100, 400, 1600, 1900, 1969, 1970, 2000, 2026, 2100, 2400, 9998
    ]) {
      for (const date of ['01-01', '02-28', '03-01', '12-31']) {
        const epoch = Date.parse(
          String(year).padStart(4, '0') + '-' + date + 'T00:07:00Z'
        )
        for (const offset of [-720, -1, 0, 345, 840]) {
          const stamp = new Date(epoch + offset * 60000).toISOString()
          expect(localClock(epoch, offset)).toEqual({
            day: stamp.slice(0, 10),
            time: stamp.slice(11, 16)
          })
        }
      }
    }
  })
  it('handles offset changes and dates that differ on either side of midnight', () => {
    const epoch = Date.UTC(2026, 11, 31, 21, 15)
    expect(localClock(epoch, 330)).toEqual({ day: '2027-01-01', time: '02:45' })
    expect(localClock(epoch, -480)).toEqual({
      day: '2026-12-31',
      time: '13:15'
    })
  })
  it.each([
    ['1900-02-28', '1900-03-01'],
    ['2000-02-28', '2000-02-29'],
    ['2100-02-28', '2100-03-01'],
    ['2028-02-28', '2028-02-29'],
    ['2028-02-29', '2028-03-01'],
    ['2026-12-31', '2027-01-01'],
    ['2026-03-08', '2026-03-09'],
    ['2026-11-01', '2026-11-02']
  ])('advances a calendar day from %s to %s', (day, next) => {
    expect(nextDay(day)).toBe(next)
    const start = update(create(), {
      note: 'Check seat',
      day,
      time: '08:45',
      daily: true
    }).list
    const done = finish(start)
    expect(done.items[1]).toMatchObject({
      id: '2',
      day: next,
      time: '08:45',
      note: 'Check seat',
      version: 1,
      done: false
    })
    const replay = changeList(done, 'editor', {
      type: 'done',
      id: '1',
      version: 2,
      done: true
    })
    expect(replay.list.items).toHaveLength(2)
    expect(finish(finish(done, false)).items).toHaveLength(2)
    expect(summarize(done, 'editor').remaining).toBe(1)
  })
  it('refuses a stale edit, stale check and stale delete', () => {
    const original = create()
    const newer = update(original, { title: 'New title' }).list
    const actions: Change[] = [
      { type: 'edit', edit: original.items[0] },
      { type: 'done', id: '1', version: 1, done: true },
      { type: 'remove', id: '1', version: 1 }
    ]
    for (const action of actions)
      expect(changeList(newer, 'owner', action)).toMatchObject({
        ok: false,
        list: newer
      })
    expect(newer.items[0].title).toBe('New title')
  })
  it('keeps viewer data read-only and hides it when access is removed', () => {
    const list = create()
    for (const role of ['viewer', 'removed'] as const) {
      expect(summarize(list, role).editable).toBe(false)
      expect(changeList(list, role, { type: 'add', title: 'New' }).ok).toBe(
        false
      )
      expect(
        changeList(list, role, { type: 'remove', id: '1', version: 1 }).list
      ).toBe(list)
    }
    expect(summarize(list, 'viewer').items).toHaveLength(1)
    expect(summarize(list, 'removed').items).toHaveLength(0)
  })
})
