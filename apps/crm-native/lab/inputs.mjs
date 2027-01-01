import assert from 'node:assert/strict'

// vx-bot/NOTE: During startup and shutdown ADB can still list an offline transport.
// Only a complete serial match identifies the emulator reserved for this lab.
export const transportState = (listing, serial) => {
  const matches = listing
    .split(/\r?\n/)
    .map(line => line.trim().split(/\s+/))
    .filter(([id]) => id === serial)
  if (matches.length === 0) return null
  assert.equal(matches.length, 1, 'Ambiguous ADB transport')
  const state = matches[0][1]
  assert(state, 'Missing ADB transport state')
  return state
}

export const readPackets = (bytes, project = 'crm') => {
  assert(['crm', 'playground'].includes(project))
  let data
  try {
    data = JSON.parse(bytes.toString('utf8'))
  } catch (cause) {
    throw new Error('Invalid CRM interaction fixture JSON', { cause })
  }
  assert(
    Array.isArray(data?.packets) && data.packets.length === 2,
    'Expected two CRM interaction packets'
  )
  assert.equal(data.project, project)
  assert.equal(data.packets[0]?.project, project)
  assert.equal(data.packets[1]?.project, 'notes')
  return data.packets
}
