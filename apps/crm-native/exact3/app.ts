import { card, change, directory } from '@vx/crm'

export const contacts = (
  space: string,
  query: string,
  leads: boolean,
  descending: boolean,
  start: number
) => directory(space, query, leads, descending, start)

export const detail = (
  snapshot: string,
  space: string,
  id: number,
  es: boolean
) => {
  const item = card(snapshot, space, id)
  const events = item.history.map(event => {
    switch (event) {
      case 'edit':
        return es ? 'Edición' : 'Edited'
      case 'attach':
        return es ? 'Adjunto' : 'Attached'
      case 'sync':
        return es ? 'Sincronizado' : 'Synced'
      case 'conflict':
        return es ? 'Conflicto' : 'Conflict'
      case 'mine':
        return es ? 'Local' : 'Kept local'
      default:
        return es ? 'Remoto' : 'Used remote'
    }
  })
  return { ...item, activity: events.join(' · ') }
}

export const revise = (
  snapshot: string,
  space: string,
  id: number,
  action: string,
  value: string
) => {
  const result = change(snapshot, space, id, action, value)
  // vx-bot/NOTE: Bound the JSON-encoded settings slot before the host writes it.
  // Three bytes per UTF-16 unit also covers surrogate pairs and escaped controls.
  if (result.saved && JSON.stringify(result.snapshot).length * 3 > 60 * 1024)
    return { snapshot, saved: false, full: true }
  return { ...result, full: false }
}
