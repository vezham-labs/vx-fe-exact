import assert from 'node:assert/strict'
import {
  lstatSync,
  mkdtempSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { simulatorKit } from '../../../vx/tools/native-kit/exact3-simulator.mjs'
import { readClosedNotebook, rehearseNotes } from './mobile-session.mjs'

const warning = 'Cannot open local notes. Check storage and the app version.'
const exclusive = (path, bytes) =>
  writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 })
const actions = {
  edited: ({ title, body }) =>
    'Open ' +
    title +
    ' and replace the note body with "' +
    body +
    '". Save once.',
  trashed: ({ title }) => 'Open Pinned and move ' + title + ' to Trash.',
  restored: ({ title }) => 'Open Trash and restore ' + title + '.'
}

// vx-bot/NOTE: Watch only metadata while UIKit owns the database. A write merely starts the close check.
const awaitEdit = async (file, step, owns) => {
  const before = lstatSync(file, { bigint: true })
  console.log(actions[step.name](step))
  const deadline = performance.now() + 120000
  while (performance.now() < deadline) {
    await delay(500)
    owns()
    const current = lstatSync(file, { bigint: true })
    assert(
      current.isFile() &&
        current.ino === before.ino &&
        current.dev === before.dev
    )
    if (current.mtimeNs === before.mtimeNs) continue
    if (
      ['-wal', '-shm', '-journal'].some(s =>
        lstatSync(file + s, { throwIfNoEntry: false })
      )
    )
      continue
    await delay(350)
    return
  }
  throw new Error('No saved edit at ' + step.name)
}

export const simulatorNotes = async (exchange, client) => {
  const storage = await rehearseNotes(exchange, async step => {
    const { source, output, name, title, body } = step
    const refused = name === 'refused'
    const count = name === 'restored' ? '0 notes' : '1 note'
    const scratch = await client.visit({
      label: name,
      expected: refused
        ? [warning, 'Vezham Notes']
        : [count, 'Vezham Notes', 'On this device'],
      forbidden: refused ? [title, body, 'On this device'] : [warning],
      prepare: work => {
        const database = join(work, 'notes.sqlite')
        exclusive(database, readClosedNotebook(source))
        return { SIMCTL_CHILD_VX_NOTES_DATABASE: database }
      },
      interact: Object.hasOwn(actions, name)
        ? (work, owns) => awaitEdit(join(work, 'notes.sqlite'), step, owns)
        : undefined
    })
    const file = join(scratch, 'notes.sqlite')
    exclusive(output, readClosedNotebook(file))
    unlinkSync(file)
    rmdirSync(scratch)
  })
  const evidence = client.evidence()
  assert.deepEqual(
    evidence.launches.map(row => row.label),
    ['opened', 'edited', 'trashed', 'restored', 'refused']
  )
  return {
    verified: 'notes-ios-launches-and-closed-copies',
    ...evidence,
    storage,
    completedAt: new Date().toISOString()
  }
}

if (import.meta.main) {
  const report = process.env.VX_NOTES_IOS_REPORT
  assert(
    report &&
      isAbsolute(report) &&
      !lstatSync(report, { throwIfNoEntry: false }),
    'Choose a new absolute VX_NOTES_IOS_REPORT'
  )
  const folder = mkdtempSync(join(tmpdir(), 'vx-notes-ios-'))
  try {
    const client = simulatorKit(folder, 'notes', process.env)
    const result = await simulatorNotes(folder, client)
    exclusive(report, JSON.stringify(result, null, 2) + '\n')
    console.log(
      'Verified five Notes launches and SQLite recovery on',
      result.device.model
    )
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
