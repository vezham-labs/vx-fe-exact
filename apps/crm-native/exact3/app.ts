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
) => change(snapshot, space, id, action, value)
