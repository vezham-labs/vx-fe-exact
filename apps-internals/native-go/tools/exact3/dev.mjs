import { openSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { ReadStream } from 'node:tty'

import { builtins } from '../../../../vx/tools/native-kit/registry.mjs'
import { diagnostic } from './diagnostic.mjs'
import { macCatalog } from './projects.mjs'
import { withPreview } from './session.mjs'
import { sources } from './source.mjs'
import { digest } from './transport.mjs'

// vx-bot/NOTE: Nx streams output but leaves the child on a pipe. Read commands
// from the foreground task's controlling terminal where one is available.
const commandInput = () => {
  if (
    process.stdin.isTTY ||
    !['dev', 'mac', 'preview', 'dev-exact3-mac'].includes(
      process.env.NX_TASK_TARGET_TARGET
    )
  )
    return process.stdin
  try {
    return new ReadStream(openSync('/dev/tty', 'r'))
  } catch (error) {
    if (!['ENXIO', 'ENODEV', 'ENOENT'].includes(error.code)) throw error
    return process.stdin
  }
}

const catalog = macCatalog()
const projects = [...builtins, ...catalog.keys]
const help = 'Choose ' + [...projects, 'retry', 'quit'].join(', ') + '.'
const cwd = process.cwd()
let project = process.env.VX_NATIVE_PROJECT || 'todos'
if (
  cwd !== resolve(import.meta.dirname, '../..') &&
  cwd !== resolve(import.meta.dirname, '../../../..')
) {
  project = basename(cwd).replace(/-native$/, '')
  if (catalog.path(project) !== cwd)
    throw new Error('Unregistered Mac preview directory')
}
let done = false
const stop = () => {
  done = true
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('SIGHUP', stop)
const fingerprint = files => digest(JSON.stringify([project, files]))

await withPreview(
  async ({ initial, build, publish, send }) => {
    console.log(
      'Native Go opened',
      project,
      '·',
      help,
      'Each reload resets the preview.'
    )
    let last = fingerprint(initial)
    const stream = commandInput()
    const input = createInterface({ input: stream, terminal: false })
    input.on('SIGINT', stop)
    input.on('line', line => {
      const value = line.trim()
      if (value === 'quit') stop()
      else if (value === 'retry') last = ''
      else if (catalog.allows(value)) project = value
      else console.log(help)
    })
    try {
      while (!done) {
        await delay(700)
        if (done) break
        try {
          await send('vx-status')
        } catch (error) {
          if (['ENOENT', 'ECONNREFUSED', 'ECONNRESET'].includes(error.code))
            break
          throw error
        }
        let phase = 'source'
        let files
        try {
          files = sources(project, catalog)
          const id = fingerprint(files)
          if (last === id) continue
          last = id
          console.log('Preparing', project)
          phase = 'compile'
          const compiled = build(files)
          phase = 'reload'
          await publish(project, compiled)
          console.log('Reloaded', project, '·', id.slice(0, 12))
        } catch {
          if (!files && last === 'invalid') continue
          if (!files) last = 'invalid'
          console.error(diagnostic(phase))
        }
      }
    } finally {
      input.close()
      if (stream !== process.stdin) stream.destroy()
    }
  },
  { foreground: true, project, catalog }
)
