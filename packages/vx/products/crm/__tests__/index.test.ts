import { describe, expect, it } from 'vitest'

import {
  card,
  change,
  contact,
  directory,
  limit,
  pageSize,
  route
} from '../src/index'

describe('CRM directory', () => {
  it('pages all 10,000 IDs in both directions without skips or duplicates', () => {
    for (const reverse of [false, true]) {
      const ids = []
      for (let start = 0; start < limit; start += pageSize) {
        const page = directory('north', '', false, reverse, start)
        ids.push(...page.rows.map(row => row.id))
        expect(page.more).toBe(start + pageSize < limit)
      }
      expect(ids).toEqual(
        Array.from({ length: limit }, (_, i) => (reverse ? limit - i : i + 1))
      )
    }
  })

  it('filters by company, name, stage and numeric ID before paging', () => {
    for (const space of ['north', 'south']) {
      const expected = Array.from({ length: limit }, (_, i) =>
        contact(space, i + 1)
      ).filter(row => row?.lead && row.company === 'Canopy')
      const last = directory(space, ' CANOPY ', true, true, 0)
      expect(last.count).toBe(expected.length)
      expect(last.rows).toEqual(expected.slice(-pageSize).reverse())
    }
    expect(directory('north', 'mira', false, false, 0).count).toBe(1250)
    expect(directory('north', '10000', false, false, 0).rows).toEqual([
      contact('north', 10000)
    ])
    expect(directory('north', 'absent', false, false, 0).count).toBe(0)
  })

  it('accepts only known workspaces and bounded, canonical contact links', () => {
    for (const hash of [
      '#/south/01',
      '#/north/0',
      '#/north/10001',
      'https://example.org',
      '#/north/1?edit',
      '#/../1',
      '#/north/1/extra'
    ])
      expect(route(hash)).toBeNull()
    expect(route('#/north/10000')).toEqual({ space: 'north', id: 10000 })
    expect(contact('external', 1)).toBeNull()
  })
})

describe('CRM local simulation', () => {
  it('denies viewer edits and excludes records in other workspaces and contacts', () => {
    const { snapshot } = change('', 'north', 1, 'edit', ' Private ')
    expect(card(snapshot, 'north', 1).note).toBe('Private')
    expect(card(snapshot, 'south', 1).note).toBe('')
    expect(card(snapshot, 'north', 2).note).toBe('')
    for (const action of [
      'edit',
      'attach',
      'sync',
      'conflict',
      'mine',
      'theirs'
    ]) {
      expect(change(snapshot, 'south', 1, action, 'blocked')).toEqual({
        snapshot,
        saved: false
      })
    }
    for (const id of [0, 10001, 1.2])
      expect(change(snapshot, 'north', id, 'edit', 'blocked').saved).toBe(false)
  })

  it.each(['mine', 'theirs'])(
    'recovers a conflict using %s and preserves the attachment',
    resolution => {
      let snapshot = ''
      const apply = (action: string, value = '') => {
        const result = change(snapshot, 'north', 1, action, value)
        snapshot = result.snapshot
        return result.saved
      }
      for (const invalid of ['  ', 'x'.repeat(241)])
        expect(apply('edit', invalid)).toBe(false)
      expect(apply('edit', 'Call')).toBe(true)
      expect(apply('attach')).toBe(true)
      expect(apply('conflict')).toBe(true)
      expect(apply('sync')).toBe(false)
      expect(apply('edit', 'overwrite')).toBe(false)
      expect(card(snapshot, 'north', 1)).toMatchObject({
        pending: true,
        note: 'Call',
        remote: 'Follow up on Friday'
      })
      expect(apply(resolution)).toBe(true)
      expect(card(snapshot, 'north', 1)).toMatchObject({
        pending: false,
        note: resolution === 'mine' ? 'Call' : 'Follow up on Friday',
        attachment: 'Call',
        history: [resolution, 'conflict', 'attach', 'edit']
      })
      expect(apply(resolution)).toBe(false)
      expect(apply('edit', 'Schedule')).toBe(true)
      expect(apply('sync')).toBe(true)
      expect(apply('sync')).toBe(false)
    }
  )
})
