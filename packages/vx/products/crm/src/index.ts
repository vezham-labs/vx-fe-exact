// vx-bot/NOTE: The pilot synthesizes the directory by ID. Only edited contacts occupy the snapshot.
const names = Object.freeze([
  'Mira Rao',
  'Leo Park',
  'Nila Das',
  'Sam Lee',
  'Aya Chen',
  'Ari Bose',
  'Ravi Shah',
  'Lina Roy'
])
const firms = Object.freeze([
  'Canopy',
  'Northstar',
  'Juniper',
  'Solace',
  'Orbit'
])
export const limit = 10000
export const pageSize = 8

export const contact = (space: string, id: number) => {
  if (
    (space !== 'north' && space !== 'south') ||
    !Number.isInteger(id) ||
    id < 1 ||
    id > limit
  )
    return null
  const index = id - 1 + (space === 'north' ? 0 : 3)
  return {
    id,
    name: names[index % names.length] + (id <= 8 ? '' : ' ' + id),
    company: firms[index % firms.length],
    lead: index % 3 === 0,
    link: '#/' + space + '/' + id
  }
}

export const route = (hash: string) => {
  const hit = /^#\/(north|south)\/([1-9][0-9]{0,4})$/.exec(hash)
  return hit && Number(hit[2]) <= limit
    ? { space: hit[1], id: Number(hit[2]) }
    : null
}

export const directory = (
  space: string,
  query: string,
  leads: boolean,
  descending: boolean,
  start: number
) => {
  const pattern = query.trim().toLowerCase()
  const offset = Number.isInteger(start) && start >= 0 ? start : 0
  // vx-bot/NOTE: The seed repeats every 8 names × 5 companies × 3 stages. Page over matching positions in that cycle so native search does not materialize 10,000 rows.
  const cycle = names.length * firms.length * 3
  const hits: number[] = []
  let count = 0
  const exactId = Number(pattern)
  if (exactId > 0) {
    const row = contact(space, exactId)
    if (row && (!leads || row.lead)) {
      hits.push(exactId)
      count = 1
    }
  } else {
    for (let n = 1; n <= cycle; n++) {
      const row = contact(space, n)
      if (!row || (leads && !row.lead)) continue
      if (
        pattern &&
        !(
          names[(n - 1 + (space === 'north' ? 0 : 3)) % names.length] +
          ' ' +
          row.company
        )
          .toLowerCase()
          .includes(pattern)
      )
        continue
      hits.push(n)
      count += Math.floor((limit - n) / cycle) + 1
    }
  }
  const rows = []
  for (let i = offset; i < count && rows.length < pageSize; i++) {
    const rank = descending ? count - i - 1 : i
    const id = hits[rank % hits.length] + cycle * Math.floor(rank / hits.length)
    const row = contact(space, id)
    if (row) rows.push(row)
  }
  return { rows, count, more: offset + rows.length < count }
}

type Card = {
  note: string
  pending: boolean
  remote: string
  attachment: string
  history: string[]
}
type Store = (Card & { link: string })[]
const read = (snapshot: string): Store => {
  return snapshot ? JSON.parse(snapshot) : []
}

export const card = (snapshot: string, space: string, id: number) => {
  const row = contact(space, id)
  const current: Card = (row &&
    read(snapshot).find(entry => entry.link === row.link)) || {
    note: '',
    pending: false,
    remote: '',
    attachment: '',
    history: []
  }
  return {
    ...current,
    name: row?.name ?? '',
    company: row?.company ?? '',
    link: row?.link ?? '',
    writable: !!row && space === 'north'
  }
}

// vx-bot/NOTE: The server revision is a deliberate competing edit in this offline exercise.
export const change = (
  snapshot: string,
  space: string,
  id: number,
  action: string,
  value: string
) => {
  const c = card(snapshot, space, id)
  const denied = { snapshot, saved: false }
  if (!c.writable) return denied
  let { note, pending, remote, attachment } = c
  const text = value.trim()
  if (remote) {
    if (action !== 'mine' && action !== 'theirs') return denied
    if (action === 'theirs') note = remote
    pending = false
    remote = ''
  } else if (action === 'edit' && text && text.length <= 240 && text !== note) {
    note = text
    pending = true
  } else if (action === 'attach' && note && attachment !== note) {
    attachment = note
  } else if (action === 'sync' && pending) {
    pending = false
  } else if (action === 'conflict' && pending) {
    remote = 'Follow up on Friday'
  } else return denied
  const store = read(snapshot).filter(entry => entry.link !== c.link)
  store.push({
    link: c.link,
    note,
    pending,
    remote,
    attachment,
    history: [action, ...c.history].slice(0, 12)
  })
  return { snapshot: JSON.stringify(store), saved: true }
}
